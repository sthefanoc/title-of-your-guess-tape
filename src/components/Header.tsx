import { Archive, BarChart3, CircleHelp, Shield } from 'lucide-react';
import { formatCaseNumber, formatShortDateKey } from '../lib/dateUtils';

export interface HeaderProps {
  dateKey: string;
  caseNumber: number;
  onOpenArchive: () => void;
  onOpenStats: () => void;
  onOpenHowToPlay: () => void;
}

export function Header({
  dateKey,
  caseNumber,
  onOpenArchive,
  onOpenStats,
  onOpenHowToPlay,
}: HeaderProps) {
  const formattedCase = formatCaseNumber(Math.max(1, caseNumber));
  const formattedDate = formatShortDateKey(dateKey);

  return (
    <header className="border-b-4 border-precinct-gold bg-precinct-navy text-precinct-manila shadow-md">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-precinct-gold bg-precinct-navy-dark shadow-inner">
            <Shield className="h-6 w-6 text-precinct-gold" aria-hidden="true" />
          </div>
          <div>
            <p className="font-mono text-[0.7rem] font-semibold uppercase tracking-widest text-precinct-evidence">
              NYPD 99th Precinct &bull; Evidence Bureau
            </p>
            <h1
              className="text-xl font-bold tracking-tight sm:text-2xl"
              style={{ fontFamily: 'var(--font-precinct-header)' }}
            >
              Title of Your Guess Tape
            </h1>
          </div>
        </div>

        <nav aria-label="Case controls" className="flex flex-wrap items-center gap-2">
          <div className="rounded border border-precinct-gold/60 bg-precinct-evidence px-2.5 py-1.5 text-right text-precinct-navy shadow-xs">
            <span className="block font-mono text-xs font-extrabold uppercase tracking-wider">
              Case {formattedCase}
            </span>
            <span className="block font-mono text-[0.68rem] font-medium text-precinct-navy/85">
              {formattedDate}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenArchive}
            className="tactile-btn touch-target inline-flex min-h-11 items-center gap-1.5 rounded-md border border-precinct-evidence/45 bg-precinct-navy-dark/80 px-3 py-2 text-base font-semibold text-precinct-manila hover:border-precinct-evidence hover:bg-precinct-navy-dark"
          >
            <Archive className="h-4 w-4 text-precinct-evidence" aria-hidden="true" />
            <span>Archive</span>
          </button>

          <button
            type="button"
            onClick={onOpenStats}
            className="tactile-btn touch-target inline-flex min-h-11 items-center gap-1.5 rounded-md border border-precinct-evidence/45 bg-precinct-navy-dark/80 px-3 py-2 text-sm font-semibold text-precinct-manila hover:border-precinct-evidence hover:bg-precinct-navy-dark"
          >
            <BarChart3 className="h-4 w-4 text-precinct-evidence" aria-hidden="true" />
            <span>Stats</span>
          </button>

          <button
            type="button"
            onClick={onOpenHowToPlay}
            className="tactile-btn touch-target inline-flex min-h-11 items-center gap-1.5 rounded-md border border-precinct-evidence/45 bg-precinct-navy-dark/80 px-3 py-2 text-sm font-semibold text-precinct-manila hover:border-precinct-evidence hover:bg-precinct-navy-dark"
          >
            <CircleHelp className="h-4 w-4 text-precinct-evidence" aria-hidden="true" />
            <span>How to Play</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
