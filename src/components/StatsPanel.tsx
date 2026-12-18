import { Flame } from 'lucide-react';
import type { PlayerStats } from '../types';

export interface StatsPanelProps {
  stats: PlayerStats;
}

export function StatsPanel({ stats }: StatsPanelProps) {
  const maxDistBucket = Math.max(1, ...stats.guessDistribution);

  return (
    <div className="space-y-5 text-precinct-ink">
      {/* Top Summary Metrics */}
      <dl className="grid grid-cols-3 gap-2.5 text-center">
        <div className="rounded-md border border-precinct-navy/20 bg-precinct-folder/65 p-3">
          <dt className="font-mono text-[0.68rem] font-bold uppercase tracking-wider text-precinct-muted">
            Cases
          </dt>
          <dd className="mt-1 font-mono text-2xl font-extrabold text-precinct-navy">
            {stats.casesPlayed}
          </dd>
        </div>

        <div className="rounded-md border border-precinct-navy/20 bg-precinct-folder/65 p-3">
          <dt className="font-mono text-[0.68rem] font-bold uppercase tracking-wider text-precinct-muted">
            Episode Win
          </dt>
          <dd className="mt-1 font-mono text-2xl font-extrabold text-precinct-navy">
            {stats.episodeWinRate}%
          </dd>
        </div>

        <div className="rounded-md border border-precinct-navy/20 bg-precinct-folder/65 p-3">
          <dt className="font-mono text-[0.68rem] font-bold uppercase tracking-wider text-precinct-muted">
            Bonus Win
          </dt>
          <dd className="mt-1 font-mono text-2xl font-extrabold text-precinct-navy">
            {stats.bonusWinRate}%
          </dd>
        </div>
      </dl>

      {/* Dual Streaks */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-md border-2 border-precinct-navy/20 bg-precinct-manila p-3.5">
          <div className="flex items-center justify-between">
            <h2
              className="text-xs font-bold uppercase tracking-wider text-precinct-navy"
              style={{ fontFamily: 'var(--font-precinct-header)' }}
            >
              Episode Streak
            </h2>
            <Flame className="h-4 w-4 text-precinct-gold" aria-hidden="true" />
          </div>
          <div className="mt-2.5 flex items-baseline justify-between font-mono">
            <div>
              <span className="block text-2xl font-extrabold text-precinct-navy">
                {stats.currentEpisodeStreak}
              </span>
              <span className="text-[0.7rem] uppercase text-precinct-muted">Current</span>
            </div>
            <div className="text-right">
              <span className="block text-xl font-bold text-precinct-navy/85">
                {stats.maxEpisodeStreak}
              </span>
              <span className="text-[0.7rem] uppercase text-precinct-muted">Best</span>
            </div>
          </div>
        </div>

        <div className="rounded-md border-2 border-precinct-navy/20 bg-precinct-manila p-3.5">
          <div className="flex items-center justify-between">
            <h2
              className="text-xs font-bold uppercase tracking-wider text-precinct-navy"
              style={{ fontFamily: 'var(--font-precinct-header)' }}
            >
              Character Streak
            </h2>
            <span aria-hidden="true" className="text-sm">
              🗣️
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline justify-between font-mono">
            <div>
              <span className="block text-2xl font-extrabold text-precinct-navy">
                {stats.currentCharacterStreak}
              </span>
              <span className="text-[0.7rem] uppercase text-precinct-muted">Current</span>
            </div>
            <div className="text-right">
              <span className="block text-xl font-bold text-precinct-navy/85">
                {stats.maxCharacterStreak}
              </span>
              <span className="text-[0.7rem] uppercase text-precinct-muted">Best</span>
            </div>
          </div>
        </div>
      </div>

      {/* Guess Distribution */}
      <div>
        <h2
          className="mb-2.5 text-xs font-bold uppercase tracking-wider text-precinct-navy"
          style={{ fontFamily: 'var(--font-precinct-header)' }}
        >
          Episode Solve Distribution
        </h2>
        <ol role="list" className="space-y-2 font-mono text-xs">
          {stats.guessDistribution.map((count, idx) => {
            const tryLabel = idx === 0 ? '1 Try' : `${idx + 1} Tries`;
            const widthPercent = Math.max(8, Math.round((count / maxDistBucket) * 100));
            return (
              <li key={tryLabel} className="flex items-center gap-2.5">
                <span className="w-14 shrink-0 font-bold text-precinct-navy">{tryLabel}</span>
                <div className="flex-1 rounded bg-precinct-folder/80 p-0.5">
                  <div
                    className="flex min-w-7 items-center justify-end rounded bg-precinct-navy px-2 py-1 font-bold text-precinct-evidence"
                    style={{ width: `${widthPercent}%` }}
                  >
                    {count}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
