import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, XCircle } from 'lucide-react';
import episodesCatalog from './data/episodes.json';
import { AttemptLog } from './components/AttemptLog';
import { GuessForm } from './components/GuessForm';
import { Header } from './components/Header';
import { HowToPlayDialog } from './components/HowToPlayDialog';
import { TranscriptMemo } from './components/TranscriptMemo';
import {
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
  submitEpisodeGuess,
  type GuessSubmissionResult,
} from './lib/gameEngine';
import { loadDailyPuzzle, type PuzzleLoaderOptions } from './lib/puzzleLoader';
import {
  loadOrCreateCaseState,
  saveCaseState,
  saveHasSeenHowToPlay,
  subscribeToUtcMidnightRollover,
} from './lib/storage';
import type { CaseGameState, DailyPuzzle, EpisodeMetadata, RevealDirection } from './types';

export interface AppProps {
  /** Optional initial UTC date key override (used in integration tests) */
  initialDateKey?: string;
  /** Optional puzzle loader overrides (used in integration tests) */
  loaderOptions?: PuzzleLoaderOptions;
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

export function App({ initialDateKey, loaderOptions, now }: AppProps = {}) {
  const nowFnRef = useRef(now ?? (() => new Date()));
  nowFnRef.current = now ?? (() => new Date());

  const [activeDateKey, setActiveDateKey] = useState<string>(
    () => initialDateKey ?? getUtcDateKey(nowFnRef.current()),
  );
  const [rolloverDateKey, setRolloverDateKey] = useState<string | null>(null);
  const [puzzle, setPuzzle] = useState<DailyPuzzle | null>(null);
  const [gameState, setGameState] = useState<CaseGameState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [countdownText, setCountdownText] = useState<string>(() =>
    formatCountdownHms(msUntilNextUtcMidnight(nowFnRef.current())),
  );

  const gameStateRef = useRef<CaseGameState | null>(null);
  gameStateRef.current = gameState;

  const episodesList = (loaderOptions?.episodes ??
    (episodesCatalog as EpisodeMetadata[])) as readonly EpisodeMetadata[];

  // Load daily puzzle & hydrate persisted localStorage state for `activeDateKey`
  useEffect(() => {
    let cancelled = false;
    setLoadError(null);

    loadDailyPuzzle(activeDateKey, loaderOptions)
      .then((loadedPuzzle) => {
        if (cancelled) return;
        const hydrated = loadOrCreateCaseState(loadedPuzzle);
        setPuzzle(loadedPuzzle);
        setGameState(hydrated);
        saveCaseState(hydrated);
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
  }, [activeDateKey, loaderOptions, reloadToken]);

  // Watch for UTC midnight rollover (`00:00:00.000Z`) and wake events
  useEffect(() => {
    const unsubscribe = subscribeToUtcMidnightRollover({
      activeDateKey,
      now: () => nowFnRef.current(),
      onRollover: (newUtcDateKey) => {
        const current = gameStateRef.current;
        if (!current || !hasPlayerInteracted(current)) {
          setRolloverDateKey(null);
          setActiveDateKey(newUtcDateKey);
        } else {
          setRolloverDateKey(newUtcDateKey);
        }
      },
    });

    return unsubscribe;
  }, [activeDateKey]);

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
    [gameState, puzzle],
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
    [episodesList, gameState, puzzle],
  );

  const handleCloseHowToPlay = useCallback(() => {
    setIsHowToPlayOpen(false);
    saveHasSeenHowToPlay(true);
  }, []);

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
        dateKey={activeDateKey}
        caseNumber={caseNumber}
        onOpenHowToPlay={() => setIsHowToPlayOpen(true)}
      />

      <main id="main-case-file" className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-4 py-6 sm:py-8">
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
            ) : (
              <section
                aria-labelledby="case-verdict-heading"
                className={`rounded-lg border-2 p-5 shadow-md ${
                  gameState.episodeOutcome === 'won'
                    ? 'border-precinct-stamp-green/50 bg-precinct-manila'
                    : 'border-precinct-stamp-red/50 bg-precinct-manila'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-precinct-navy/15 pb-3.5">
                  <div className="flex items-center gap-2.5">
                    {gameState.episodeOutcome === 'won' ? (
                      <CheckCircle2
                        className="h-6 w-6 shrink-0 text-precinct-stamp-green"
                        aria-hidden="true"
                      />
                    ) : (
                      <XCircle
                        className="h-6 w-6 shrink-0 text-precinct-stamp-red"
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <p className="font-mono text-xs font-bold uppercase tracking-widest text-precinct-muted">
                        {gameState.episodeOutcome === 'won'
                          ? `Solved in ${gameState.attempts.length}/${3} Tries`
                          : 'Case Closed • Out of Attempts'}
                      </p>
                      <h2
                        id="case-verdict-heading"
                        className={`text-lg font-bold uppercase tracking-wide sm:text-xl ${
                          gameState.episodeOutcome === 'won'
                            ? 'text-precinct-stamp-green'
                            : 'text-precinct-stamp-red'
                        }`}
                        style={{ fontFamily: 'var(--font-precinct-header)' }}
                      >
                        {gameState.episodeOutcome === 'won'
                          ? 'Nine-Nine! Case Solved'
                          : 'Incident Logged — Answer Revealed'}
                      </h2>
                    </div>
                  </div>

                  <div className="inline-flex items-center gap-1.5 rounded border border-precinct-navy/20 bg-precinct-folder px-3 py-1.5 font-mono text-xs font-semibold text-precinct-navy">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Next Case: {countdownText}</span>
                  </div>
                </div>

                <div className="mt-3.5 space-y-1">
                  <p className="text-base font-bold text-precinct-navy sm:text-lg">
                    {puzzle.metadata.code} &mdash; &ldquo;{puzzle.metadata.title}&rdquo;
                  </p>
                  <p className="font-mono text-xs text-precinct-muted">
                    Season {puzzle.metadata.season}, Episode {puzzle.metadata.episode} &bull;
                    Original Air Date: {puzzle.metadata.airDate} &bull; Starting Quote Speaker:{' '}
                    <strong className="text-precinct-navy">
                      {puzzle.targetLine.speaker ?? 'Unidentified'}
                    </strong>
                  </p>
                </div>
              </section>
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
      </footer>

      <HowToPlayDialog isOpen={isHowToPlayOpen} onClose={handleCloseHowToPlay} />
    </div>
  );
}

export default App;
