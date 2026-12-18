import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  Clock,
  FileWarning,
  Flame,
  Share2,
  Star,
  Trophy,
} from 'lucide-react';
import { SupportLink } from './SupportLink';
import { findCharacterByCanonical } from '../lib/characters';
import { formatShortDateKey } from '../lib/dateUtils';
import { MAX_GUESS_ATTEMPTS } from '../lib/gameEngine';
import { buildShareableCaseReport, shareOrCopyCaseReport } from '../lib/share';
import type { CaseGameState, CharacterEntry, DailyPuzzle, PlayerStats } from '../types';

export interface EpisodeDossierProps {
  puzzle: DailyPuzzle;
  gameState: CaseGameState;
  stats: PlayerStats;
  countdownText: string;
  characters?: readonly CharacterEntry[];
  onOpenStats: () => void;
}

export function EpisodeDossier({
  puzzle,
  gameState,
  stats,
  countdownText,
  characters,
  onOpenStats,
}: EpisodeDossierProps) {
  const [shareFeedback, setShareFeedback] = useState<string>('');
  const [shareSucceeded, setShareSucceeded] = useState(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAnnouncementRef = useRef<string>('');

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const isEpisodeWin = gameState.episodeOutcome === 'won';
  const targetSpeakerCanonical = puzzle.targetLine.speaker ?? 'Unidentified';
  const speakerEntry = findCharacterByCanonical(puzzle.targetLine.speaker, characters);
  const speakerDisplay =
    speakerEntry && speakerEntry.fullName !== speakerEntry.canonical
      ? `${speakerEntry.canonical} (${speakerEntry.fullName})`
      : targetSpeakerCanonical;

  const announceFeedback = (baseMessage: string, ok: boolean) => {
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
    }

    // Append NBSP when repeating identical text so Safari VoiceOver always announces repeat copies
    let nextMessage = baseMessage;
    if (nextMessage === lastAnnouncementRef.current) {
      nextMessage = `${baseMessage}\u00A0`;
    }
    lastAnnouncementRef.current = nextMessage;

    setShareSucceeded(ok);
    setShareFeedback(nextMessage);

    feedbackTimerRef.current = setTimeout(() => {
      setShareSucceeded(false);
      setShareFeedback('');
    }, 2500);
  };

  const handleShareClick = async () => {
    const report = buildShareableCaseReport(puzzle, gameState);
    const outcome = await shareOrCopyCaseReport(report);

    if (outcome.method === 'web-share') {
      if (outcome.ok) {
        announceFeedback('Case report shared!', true);
      }
      return;
    }

    if (outcome.ok) {
      announceFeedback('Case report copied to clipboard!', true);
    } else {
      announceFeedback('Unable to copy case report.', false);
    }
  };

  return (
    <section
      aria-labelledby="case-dossier-heading"
      className={`overflow-hidden rounded-lg border-2 bg-precinct-manila shadow-md ${
        isEpisodeWin ? 'border-precinct-gold' : 'border-precinct-stamp-red/60'
      }`}
    >
      {/* Verdict Classification Banner */}
      <div
        className={`flex flex-wrap items-start justify-between gap-3 border-b-2 px-5 py-4 ${
          isEpisodeWin
            ? 'border-precinct-gold bg-precinct-navy text-precinct-manila'
            : 'border-precinct-stamp-red/40 bg-precinct-stamp-red/12 text-precinct-ink'
        }`}
      >
        <div className="flex items-start gap-3">
          {isEpisodeWin ? (
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-precinct-gold bg-precinct-navy-dark text-precinct-evidence">
              <Trophy className="h-5 w-5" aria-hidden="true" />
            </div>
          ) : (
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-precinct-stamp-red/50 bg-precinct-stamp-red/15 text-precinct-stamp-red">
              <FileWarning className="h-5 w-5" aria-hidden="true" />
            </div>
          )}

          <div>
            <p
              className={`font-mono text-xs font-bold uppercase tracking-widest ${
                isEpisodeWin ? 'text-precinct-evidence' : 'text-precinct-stamp-red'
              }`}
            >
              {isEpisodeWin
                ? `Solved in ${gameState.attempts.length}/${MAX_GUESS_ATTEMPTS} Tries`
                : 'Episode Attempts Exhausted • Dossier Unsealed'}
            </p>
            <h2
              id="case-dossier-heading"
              className={`text-xl font-bold tracking-tight ${
                isEpisodeWin ? 'text-precinct-manila' : 'text-precinct-stamp-red'
              }`}
              style={{ fontFamily: 'var(--font-precinct-header)' }}
            >
              {isEpisodeWin ? 'Halloween Heist Champion' : 'Internal Affairs Incident File'}
            </h2>
          </div>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 font-mono text-xs font-semibold ${
            isEpisodeWin
              ? 'border-precinct-evidence/35 bg-precinct-navy-dark/80 text-precinct-evidence'
              : 'border-precinct-navy/20 bg-precinct-folder text-precinct-navy'
          }`}
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Next Case: {countdownText}</span>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {/* Episode Title & Bonus Verdict */}
        <div className="space-y-2.5 border-b border-precinct-navy/15 pb-4">
          <p className="font-mono text-xs font-bold uppercase tracking-widest text-precinct-muted">
            Complete Case Dossier &bull; {puzzle.metadata.code}
          </p>
          <h3
            className="text-xl font-bold text-precinct-navy sm:text-2xl"
            style={{ fontFamily: 'var(--font-precinct-header)' }}
          >
            &ldquo;{puzzle.metadata.title}&rdquo;
          </h3>

          {gameState.bonusOutcome === 'won' ? (
            <p className="inline-flex items-center gap-1.5 rounded border border-precinct-stamp-green/40 bg-precinct-stamp-green/12 px-3 py-1 font-mono text-xs font-bold text-precinct-stamp-green">
              <span>🗣️🟩 Bonus Solved: Spoken by {targetSpeakerCanonical}</span>
            </p>
          ) : gameState.bonusOutcome === 'lost' ? (
            <p className="inline-flex flex-wrap items-center gap-1.5 rounded border border-precinct-stamp-red/40 bg-precinct-stamp-red/12 px-3 py-1 font-mono text-xs font-bold text-precinct-stamp-red">
              <span>
                🗣️🟥 Bonus Missed: Guessed {gameState.bonusGuess ?? 'Unknown'} &bull; Actual Speaker:{' '}
                {targetSpeakerCanonical}
              </span>
            </p>
          ) : null}
        </div>

        {/* Episode Metadata Definition Grid */}
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div className="rounded border border-precinct-navy/15 bg-precinct-folder/55 p-3">
            <dt className="font-mono text-[0.7rem] font-bold uppercase tracking-wider text-precinct-muted">
              Starting Quote Speaker
            </dt>
            <dd className="mt-0.5 font-semibold text-precinct-navy">{speakerDisplay}</dd>
          </div>

          <div className="rounded border border-precinct-navy/15 bg-precinct-folder/55 p-3">
            <dt className="font-mono text-[0.7rem] font-bold uppercase tracking-wider text-precinct-muted">
              Season &amp; Broadcast Air Date
            </dt>
            <dd className="mt-0.5 font-semibold text-precinct-navy">
              Season {puzzle.metadata.season}, Episode {puzzle.metadata.episode} &bull;{' '}
              {formatShortDateKey(puzzle.metadata.airDate)}
            </dd>
          </div>

          <div className="rounded border border-precinct-navy/15 bg-precinct-folder/55 p-3">
            <dt className="font-mono text-[0.7rem] font-bold uppercase tracking-wider text-precinct-muted">
              Directed By
            </dt>
            <dd className="mt-0.5 font-semibold text-precinct-navy">{puzzle.metadata.director}</dd>
          </div>

          <div className="rounded border border-precinct-navy/15 bg-precinct-folder/55 p-3">
            <dt className="font-mono text-[0.7rem] font-bold uppercase tracking-wider text-precinct-muted">
              Written By &amp; IMDb Rating
            </dt>
            <dd className="mt-0.5 flex flex-wrap items-center justify-between gap-2 font-semibold text-precinct-navy">
              <span>{puzzle.metadata.writers}</span>
              <span className="inline-flex items-center gap-1 rounded bg-precinct-evidence px-2 py-0.5 font-mono text-xs font-bold text-precinct-navy">
                <Star className="h-3.5 w-3.5 fill-precinct-gold text-precinct-navy" aria-hidden="true" />
                {puzzle.metadata.imdbRating.toFixed(1)}
              </span>
            </dd>
          </div>
        </dl>

        {/* Dual Streaks Inline Summary */}
        <div className="grid grid-cols-2 gap-3 rounded-md border border-precinct-navy/20 bg-precinct-folder/75 p-3 text-center">
          <div>
            <p className="font-mono text-[0.7rem] font-bold uppercase tracking-wider text-precinct-muted">
              Episode Streak
            </p>
            <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-xl font-extrabold text-precinct-navy">
              <Flame className="h-4 w-4 text-precinct-gold" aria-hidden="true" />
              <span>{stats.currentEpisodeStreak}</span>
            </p>
            <p className="font-mono text-[0.68rem] text-precinct-muted">
              Best: {stats.maxEpisodeStreak}
            </p>
          </div>

          <div className="border-l border-precinct-navy/15">
            <p className="font-mono text-[0.7rem] font-bold uppercase tracking-wider text-precinct-muted">
              Character Streak
            </p>
            <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-xl font-extrabold text-precinct-navy">
              <span>🗣️</span>
              <span>{stats.currentCharacterStreak}</span>
            </p>
            <p className="font-mono text-[0.68rem] text-precinct-muted">
              Best: {stats.maxCharacterStreak}
            </p>
          </div>
        </div>

        {/* Share Case Report & View Precinct Stats Actions */}
        <div className="space-y-2 pt-1">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleShareClick}
              data-copied={shareSucceeded ? '' : undefined}
              className="tactile-btn touch-target inline-flex min-h-11 items-center justify-center gap-2 rounded-md border-2 border-precinct-navy bg-precinct-navy px-4 py-2.5 text-base font-bold text-precinct-evidence shadow-sm hover:bg-precinct-navy-dark"
            >
              {shareSucceeded ? (
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{shareSucceeded ? 'Case Report Ready' : 'Share Case Report'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenStats}
              className="tactile-btn touch-target inline-flex min-h-11 items-center justify-center gap-2 rounded-md border-2 border-precinct-navy/35 bg-precinct-folder px-4 py-2.5 text-base font-bold text-precinct-navy hover:border-precinct-navy hover:bg-precinct-evidence/50"
            >
              <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Precinct Service Record</span>
            </button>
          </div>

          {/* Live region kept OUTSIDE the button so screen readers announce copy/share feedback reliably */}
          <p
            role="status"
            className={`min-h-5 text-center font-mono text-xs font-semibold transition-opacity ${
              shareFeedback ? 'opacity-100 text-precinct-stamp-green' : 'opacity-0'
            }`}
          >
            {shareFeedback}
          </p>
        </div>
        <section className="rounded border border-dashed border-precinct-navy/30 bg-precinct-manila px-3 pt-3 text-center">
          <h3 className="font-precinct-header text-base font-bold text-precinct-navy">
            Precinct Breakroom
          </h3>
          <p className="text-sm text-precinct-muted">
            Every case is free. Tips are always optional.
          </p>
          <SupportLink />
        </section>
      </div>
    </section>
  );
}
