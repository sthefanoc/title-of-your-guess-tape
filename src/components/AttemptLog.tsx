import { ClipboardList } from 'lucide-react';
import { MAX_GUESS_ATTEMPTS, MAX_TOTAL_VISIBLE_LINES } from '../lib/gameEngine';
import type { EpisodeOutcome, GuessAttempt } from '../types';

export interface AttemptLogProps {
  attempts: readonly GuessAttempt[];
  episodeOutcome: EpisodeOutcome;
}

export function AttemptLog({ attempts, episodeOutcome }: AttemptLogProps) {
  const slots = Array.from({ length: MAX_GUESS_ATTEMPTS }, (_, idx) => attempts[idx] ?? null);

  return (
    <section
      aria-labelledby="attempt-log-heading"
      className="rounded-lg border-2 border-precinct-navy/20 bg-precinct-folder/65 p-4 shadow-sm sm:p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-precinct-navy" aria-hidden="true" />
          <h2
            id="attempt-log-heading"
            className="text-sm font-bold uppercase tracking-wider text-precinct-navy sm:text-base"
            style={{ fontFamily: 'var(--font-precinct-header)' }}
          >
            Detective Attempt Log
          </h2>
        </div>
        <span className="font-mono text-xs font-semibold text-precinct-muted">
          {attempts.length}/{MAX_GUESS_ATTEMPTS} Filed
        </span>
      </div>

      <ol role="list" className="space-y-2.5">
        {slots.map((attempt, index) => {
          const tryNumber = index + 1;

          if (!attempt) {
            return (
              <li
                key={`slot-${tryNumber}`}
                className="flex min-h-14 items-center justify-between rounded-md border border-dashed border-precinct-navy/25 bg-precinct-manila/55 px-3.5 py-2.5 font-mono text-xs text-precinct-muted"
              >
                <span>Try {tryNumber}</span>
                <span>
                  {episodeOutcome === 'pending'
                    ? 'Awaiting detective filing'
                    : 'Unused attempt'}
                </span>
              </li>
            );
          }

          return (
            <li
              key={`attempt-${tryNumber}-${attempt.code}`}
              className="flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-md border border-precinct-navy/25 bg-precinct-manila px-3.5 py-2.5 shadow-2xs"
            >
              <div className="min-w-0">
                <span className="mr-2 font-mono text-xs font-bold uppercase tracking-wider text-precinct-muted">
                  Try {tryNumber}
                </span>
                <span className="font-semibold text-precinct-navy">
                  {attempt.code} &mdash; {attempt.title}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
                <span
                  className="rounded border border-precinct-navy/20 bg-precinct-folder px-2 py-0.5 font-bold text-precinct-navy"
                  aria-label={`${attempt.revealedCount} of ${MAX_TOTAL_VISIBLE_LINES} lines revealed`}
                >
                  📼 {attempt.revealedCount}/{MAX_TOTAL_VISIBLE_LINES}
                </span>

                <span
                  className={`rounded border px-2 py-0.5 font-bold ${
                    attempt.seasonCorrect
                      ? 'border-precinct-stamp-green/40 bg-precinct-stamp-green/15 text-precinct-stamp-green'
                      : 'border-precinct-stamp-red/40 bg-precinct-stamp-red/15 text-precinct-stamp-red'
                  }`}
                >
                  {attempt.seasonCorrect ? '🟩 Correct Season' : '🟥 Wrong Season'}
                </span>

                <span
                  className={`rounded border px-2 py-0.5 font-bold ${
                    attempt.episodeCorrect
                      ? 'border-precinct-stamp-green/40 bg-precinct-stamp-green/15 text-precinct-stamp-green'
                      : 'border-precinct-stamp-red/40 bg-precinct-stamp-red/15 text-precinct-stamp-red'
                  }`}
                >
                  {attempt.episodeCorrect ? '🟩 Correct Episode' : '🟥 Wrong Episode'}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
