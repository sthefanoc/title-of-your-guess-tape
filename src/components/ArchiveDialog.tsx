import { memo, useMemo } from 'react';
import { EPOCH_DATE_KEY, enumerateDateKeysInclusive, formatCaseNumber } from '../lib/dateUtils';
import { getCaseStatus, type PersistedStoreV1 } from '../lib/storage';
import { ModalDialog } from './ModalDialog';

const shortDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric',
});

interface ArchiveProps {
  active: string;
  today: string;
  store: PersistedStoreV1;
  isOpen: boolean;
  onClose: () => void;
  onSelect: (key: string) => void;
}

const badges = {
  Solved: 'bg-precinct-navy text-precinct-manila',
  Missed: 'bg-precinct-stamp-red text-white',
  'Bonus Pending': 'bg-precinct-evidence',
  'In Progress': 'bg-precinct-folder',
  Unsolved: 'border border-precinct-muted',
};

export const ArchiveDialog = memo(function ArchiveDialog({
  active, today, store, isOpen, onClose, onSelect,
}: ArchiveProps) {
  const keys = useMemo(() => isOpen
    ? enumerateDateKeysInclusive(EPOCH_DATE_KEY, today).reverse()
    : [], [isOpen, today]);
  return (
    <ModalDialog isOpen={isOpen} onClose={onClose} title="99th Precinct Filing Cabinet"
      eyebrow={`Case archive • ${keys.length} files • UTC`}>
      <ol className="manila-ruled-paper">
        {keys.map((key, index) => {
          const status = getCaseStatus(store, key);
          return (
            <li key={key} className="archive-row">
              <button aria-current={key === active ? 'date' : undefined}
                onClick={() => onSelect(key)}
                className="touch-target flex min-h-16 w-full flex-wrap items-center justify-between gap-1 border-b border-precinct-navy/20 px-2 text-left font-mono text-base hover:bg-precinct-folder aria-current-date:bg-precinct-folder">
                <span className="font-bold">Case {formatCaseNumber(keys.length - index)}
                  <time className="block text-sm font-normal" dateTime={key}>{shortDate.format(new Date(key))}</time>
                </span>
                <span className={`rounded px-2 py-1 text-sm font-bold ${badges[status]}`}>{status}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </ModalDialog>
  );
});
