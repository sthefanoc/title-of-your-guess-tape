import { Preferences } from './components/Preferences';
import { useCallback, useMemo, useEffect, useRef, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { SupportLink } from './components/SupportLink';
import charactersCatalog from './data/characters.json';
import episodesCatalog from './data/episodes.json';
import { ArchiveDialog } from './components/ArchiveDialog';
import { ArchiveNavBar } from './components/ArchiveNavBar';
import { AttemptLog } from './components/AttemptLog';
import { BonusRoundForm } from './components/BonusRoundForm';
import { EpisodeDossier } from './components/EpisodeDossier';
import { GuessForm } from './components/GuessForm';
import { Header } from './components/Header';
import { HowToPlayDialog } from './components/HowToPlayDialog';
import { ModalDialog } from './components/ModalDialog';
import { StatsPanel } from './components/StatsPanel';
import { TranscriptMemo } from './components/TranscriptMemo';
import {
  EPOCH_DATE_KEY,
  formatCaseNumber,
  getCaseNumberForDateKey,
  getUtcDateKey,
  msUntilNextUtcMidnight,
} from './lib/dateUtils';
import {
  canExpandLine,
  expandTranscriptLine,
  getRemainingExpansions,
  getRevealedLineCount,
  getVisibleTranscriptLines,
  hasPlayerInteracted,
  submitCharacterBonusGuess,
  submitEpisodeGuess,
  type GuessSubmissionResult,
} from './lib/gameEngine';
import { loadDailyPuzzle, loadPuzzleSchedule, type PuzzleLoaderOptions } from './lib/puzzleLoader';
import {
  hydrateCase,
  readPersistedStore,
  reconcileSchedule,
  recomputeStatsFromHistory,
  withCaseState,
  writePersistedStore,
  type PersistedStoreV1,
  subscribeToUtcMidnightRollover,
} from './lib/storage';
import type {
  CaseGameState,
  CharacterEntry,
  DailyPuzzle,
  EpisodeMetadata,
  RevealDirection,
} from './types';

export interface AppProps {
  /** Optional initial UTC date key override (used in integration tests) */
  initialDateKey?: string;
  /** Optional puzzle loader overrides (used in integration tests) */
  loaderOptions?: PuzzleLoaderOptions;
  /** Optional character catalog override (used in integration tests) */
  characters?: readonly CharacterEntry[];
  /** Optional clock provider override (used in midnight rollover tests) */
  now?: () => Date;
}

function formatCountdownHms(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

export function App({ initialDateKey, loaderOptions, characters, now }: AppProps = {}) {
  const nowFnRef = useRef(now ?? (() => new Date()));
  nowFnRef.current = now ?? (() => new Date());

  const [todayDateKey, setTodayDateKey] = useState<string>(
    () => initialDateKey ?? getUtcDateKey(nowFnRef.current()),
  );
  const [activeDateKey, setActiveDateKey] = useState(todayDateKey);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [rolloverDateKey, setRolloverDateKey] = useState<string | null>(null);
  const [puzzle, setPuzzle] = useState<DailyPuzzle | null>(null);
  const [gameState, setGameState] = useState<CaseGameState | null>(null);
  const [store, setStore] = useState(readPersistedStore);
  const session = useRef(store);
  const memoryOnly = useRef(false);
  const scheduleRef = useRef<readonly number[] | null>(null);
  const latestStore = useCallback(() => {
    if (memoryOnly.current) return session.current;
    const disk = readPersistedStore();
    return scheduleRef.current
      ? reconcileSchedule(disk, scheduleRef.current, loaderOptions?.epochDateKey)
      : disk;
  }, [loaderOptions?.epochDateKey]);
  const persist = useCallback((next: PersistedStoreV1) => {
    session.current = next;
    memoryOnly.current = !writePersistedStore(next);
    setStore(next);
  }, []);
  const saveCaseState = useCallback((state: CaseGameState) => {
    persist(withCaseState(latestStore(), state));
  }, [persist, latestStore]);
  const playerStats = useMemo(
    () => recomputeStatsFromHistory(store.history, todayDateKey),
    [store.history, todayDateKey],
  );
  const closeArchive = useCallback(() => setArchiveOpen(false), []);
  const selectCase = useCallback((key: string) => {
    if (key < EPOCH_DATE_KEY || key > todayDateKey) return;
    setArchiveOpen(false);
    setRolloverDateKey(null);
    setActiveDateKey(key);
  }, [todayDateKey]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const [countdownText, setCountdownText] = useState<string>(() =>
    formatCountdownHms(msUntilNextUtcMidnight(nowFnRef.current())),
  );

  const gameStateRef = useRef<CaseGameState | null>(null);
  gameStateRef.current = gameState;

  const episodesList = (loaderOptions?.episodes ??
    (episodesCatalog as EpisodeMetadata[])) as readonly EpisodeMetadata[];
  const charactersList = (characters ??
    (charactersCatalog as CharacterEntry[])) as readonly CharacterEntry[];

  // Load daily puzzle & hydrate persisted localStorage state for `activeDateKey`
  useEffect(() => {
    let cancelled = false;
    setLoadError(null);

    if (activeDateKey < EPOCH_DATE_KEY) {
      setLoadError('The first case opens on January 1, 2026 UTC. Check your device clock.');
      return;
    }

    loadPuzzleSchedule(loaderOptions)
      .then(async (schedule) => {
        if (cancelled) return;
        scheduleRef.current = schedule;
        persist(latestStore());
        const loadedPuzzle = await loadDailyPuzzle(activeDateKey, loaderOptions, schedule);
        if (cancelled) return;
        const hydrated = hydrateCase(session.current, loadedPuzzle);
        setPuzzle(loadedPuzzle);
        setGameState(hydrated);
        if (hydrated.phase === 'completed') saveCaseState(hydrated);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load daily case transcript.',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [activeDateKey, loaderOptions, reloadToken, persist, saveCaseState, latestStore]);

  // Watch for UTC midnight rollover (`00:00:00.000Z`) and wake events
  useEffect(() => {
    const unsubscribe = subscribeToUtcMidnightRollover({
      activeDateKey: todayDateKey,
      now: () => nowFnRef.current(),
      onRollover: (newUtcDateKey) => {
        setTodayDateKey(newUtcDateKey);
        if (activeDateKey < todayDateKey && activeDateKey <= newUtcDateKey) {
          setRolloverDateKey((previous) => previous && activeDateKey < newUtcDateKey
            ? newUtcDateKey : null);
          return;
        }
        const current = gameStateRef.current;
        if (activeDateKey > newUtcDateKey || current?.dateKey !== activeDateKey || !hasPlayerInteracted(current)) {
          setRolloverDateKey(null);
          setActiveDateKey(newUtcDateKey);
        } else {
          setRolloverDateKey(newUtcDateKey);
        }
      },
    });

    return unsubscribe;
  }, [activeDateKey, todayDateKey]);

  // Update next-case UTC countdown every second while case is completed
  useEffect(() => {
    if (gameState?.phase !== 'completed') return;

    const updateTimer = () => {
      setCountdownText(formatCountdownHms(msUntilNextUtcMidnight(nowFnRef.current())));
    };
    updateTimer();
    const id = setInterval(updateTimer, 1000);
    return () => clearInterval(id);
  }, [gameState?.phase]);

  const handleExpand = useCallback(
    (direction: RevealDirection) => {
      if (!puzzle || !gameState) return;
      const next = expandTranscriptLine(gameState, puzzle, direction);
      if (next !== gameState) {
        setGameState(next);
        saveCaseState(next);
      }
    },
    [gameState, puzzle, saveCaseState],
  );

  const handleSubmitGuess = useCallback(
    (season: number, episode: number): GuessSubmissionResult => {
      if (!puzzle || !gameState) {
        return {
          state: gameState!,
          accepted: false,
          error: 'Case file is still loading.',
        };
      }

      const result = submitEpisodeGuess(gameState, puzzle, { season, episode }, episodesList);
      if (result.accepted) {
        setGameState(result.state);
        saveCaseState(result.state);
      }
      return result;
    },
    [saveCaseState, episodesList, gameState, puzzle],
  );

  const handleSubmitBonusGuess = useCallback(
    (characterInput: string): GuessSubmissionResult => {
      if (!puzzle || !gameState) {
        return {
          state: gameState!,
          accepted: false,
          error: 'Case file is still loading.',
        };
      }

      const result = submitCharacterBonusGuess(
        gameState,
        puzzle,
        characterInput,
        charactersList,
      );
      if (result.accepted) {
        setGameState(result.state);
        saveCaseState(result.state);
      }
      return result;
    },
    [saveCaseState, charactersList, gameState, puzzle],
  );

  const handleCloseHowToPlay = useCallback(() => {
    setIsHowToPlayOpen(false);
    persist({ ...latestStore(), hasSeenHowToPlay: true });
  }, [persist, latestStore]);

  const caseNumber =
    puzzle?.dateKey === activeDateKey
      ? puzzle.caseNumber
      : getCaseNumberForDateKey(activeDateKey);
  const isActivePuzzleReady =
    puzzle !== null &&
    gameState !== null &&
    puzzle.dateKey === activeDateKey &&
    gameState.dateKey === activeDateKey;

  return (
    <div className="flex min-h-screen flex-col bg-precinct-desk text-precinct-ink">
      <a
        href="#main-case-file"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:border-2 focus:border-precinct-gold focus:bg-precinct-navy focus:px-4 focus:py-2 focus:font-semibold focus:text-precinct-evidence focus:shadow-lg"
      >
        Skip to case file
      </a>

      <Header
        onOpenArchive={() => setArchiveOpen(true)}
        dateKey={activeDateKey}
        caseNumber={caseNumber}
        onOpenStats={() => setIsStatsOpen(true)}
        onOpenHowToPlay={() => setIsHowToPlayOpen(true)}
      />

      <main
        id="main-case-file"
        className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-4 py-6 sm:py-8"
      >
        <ArchiveNavBar
          active={activeDateKey}
          today={todayDateKey}
          onSelect={selectCase}
          onOpen={() => setArchiveOpen(true)}
        />
        {rolloverDateKey ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-precinct-gold bg-precinct-navy px-4 py-3 text-precinct-manila shadow-md"
          >
            <p className="text-sm font-medium">
              <strong className="text-precinct-evidence">Midnight Precinct Dispatch:</strong> A new
              daily case file ({formatCaseNumber(getCaseNumberForDateKey(rolloverDateKey))}) is now
              available!
            </p>
            <button
              type="button"
              onClick={() => {
                const targetKey = rolloverDateKey;
                setRolloverDateKey(null);
                setActiveDateKey(targetKey);
              }}
              className="tactile-btn touch-target inline-flex min-h-11 items-center gap-1.5 rounded-md bg-precinct-evidence px-3.5 py-2 text-sm font-bold text-precinct-navy hover:bg-precinct-gold"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Open Today&rsquo;s Case</span>
            </button>
          </div>
        ) : null}

        {loadError ? (
          <section
            aria-labelledby="case-load-error-heading"
            className="rounded-lg border-2 border-precinct-stamp-red/50 bg-precinct-manila p-6 shadow-md"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-6 w-6 shrink-0 text-precinct-stamp-red"
                aria-hidden="true"
              />
              <div className="space-y-3">
                <h2
                  id="case-load-error-heading"
                  className="text-lg font-bold text-precinct-stamp-red"
                  style={{ fontFamily: 'var(--font-precinct-header)' }}
                >
                  Evidence Room Retrieval Error
                </h2>
                <p className="font-mono text-sm text-precinct-ink">{loadError}</p>
                <p>Offline? Only downloaded seasons are available. Reconnect and retry for a new case.</p>
                <button
                  type="button"
                  onClick={() => setReloadToken((n) => n + 1)}
                  className="tactile-btn touch-target inline-flex min-h-11 items-center gap-2 rounded-md bg-precinct-navy px-4 py-2 text-sm font-bold text-precinct-evidence hover:bg-precinct-navy-dark"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Retry Case Retrieval</span>
                </button>
              </div>
            </div>
          </section>
        ) : !isActivePuzzleReady ? (
          <div
            aria-busy="true"
            className="manila-ruled-paper min-h-72 rounded-lg border-2 border-precinct-navy/20 p-6 shadow-md"
          >
            <p className="font-mono text-sm font-semibold uppercase tracking-wider text-precinct-muted">
              Unsealing 99th Precinct Interrogation Tape&hellip;
            </p>
          </div>
        ) : (
          <>
            <TranscriptMemo
              visibleLines={getVisibleTranscriptLines(gameState, puzzle)}
              revealedCount={getRevealedLineCount(gameState)}
              remainingExpansions={getRemainingExpansions(gameState)}
              canExpandBefore={canExpandLine(gameState, puzzle, 'before')}
              canExpandAfter={canExpandLine(gameState, puzzle, 'after')}
              isGuessingPhase={gameState.phase === 'guessing_episode'}
              onExpandBefore={() => handleExpand('before')}
              onExpandAfter={() => handleExpand('after')}
            />

            {gameState.phase === 'guessing_episode' ? (
              <GuessForm
                episodes={episodesList}
                attempts={gameState.attempts}
                onSubmitGuess={handleSubmitGuess}
              />
            ) : gameState.phase === 'bonus_round' ? (
              <BonusRoundForm
                startingQuote={puzzle.targetLine.text}
                episodeOutcome={gameState.episodeOutcome}
                attemptsUsed={gameState.attempts.length}
                characters={charactersList}
                onSubmitBonusGuess={handleSubmitBonusGuess}
              />
            ) : (
              <EpisodeDossier
                puzzle={puzzle}
                gameState={gameState}
                stats={playerStats}
                countdownText={countdownText}
                characters={charactersList}
                onOpenStats={() => setIsStatsOpen(true)}
              />
            )}

            <AttemptLog
              attempts={gameState.attempts}
              episodeOutcome={gameState.episodeOutcome}
            />
          </>
        )}
      </main>

      <footer className="border-t border-precinct-navy/15 bg-precinct-folder/70 py-4 text-center text-xs text-precinct-muted">
        <p>NYPD 99th Precinct Detective Bureau &bull; Daily Case File Archive</p>
        <SupportLink />
        <Preferences />
      </footer>

      <ArchiveDialog
        active={activeDateKey}
        today={todayDateKey}
        store={store}
        isOpen={archiveOpen}
        onClose={closeArchive}
        onSelect={selectCase}
      />
      <HowToPlayDialog isOpen={isHowToPlayOpen} onClose={handleCloseHowToPlay} />

      <ModalDialog
        isOpen={isStatsOpen}
        onClose={() => setIsStatsOpen(false)}
        eyebrow="NYPD 99th Precinct • Personnel Record"
        title="Detective Service Stats"
      >
        <StatsPanel stats={playerStats} />
      </ModalDialog>
    </div>
  );
}

export default App;
