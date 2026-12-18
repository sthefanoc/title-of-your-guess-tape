import { addDaysToDateKey, EPOCH_DATE_KEY, formatShortDateKey } from '../lib/dateUtils';

interface ArchiveNavProps {
  active: string;
  today: string;
  onSelect: (key: string) => void;
  onOpen: () => void;
}

export function ArchiveNavBar({ active, today, onSelect, onOpen }: ArchiveNavProps) {
  const button = 'touch-target tactile-btn min-h-11 rounded bg-precinct-navy px-2 text-base font-semibold text-precinct-manila hover:text-precinct-evidence disabled:opacity-50';
  return (
    <nav aria-label="Case archive" className="space-y-2">
      <p aria-live="polite" className={active < today
        ? 'rounded border-l-4 border-precinct-gold bg-precinct-evidence p-2 font-mono font-bold'
        : 'sr-only'}>
        {active < today ? 'Viewing Archived Case' : 'Today’s Case'} · {formatShortDateKey(active)} UTC
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button className={button} disabled={active <= EPOCH_DATE_KEY}
          onClick={() => onSelect(addDaysToDateKey(active, -1))}>Previous Case</button>
        <button className={button} disabled={active >= today}
          onClick={() => onSelect(addDaysToDateKey(active, 1))}>Next Case</button>
        <button className={button} onClick={onOpen} aria-haspopup="dialog">Filing Cabinet</button>
        <button className={button} disabled={active >= today}
          onClick={() => onSelect(today)}>Jump to Today</button>
      </div>
    </nav>
  );
}
