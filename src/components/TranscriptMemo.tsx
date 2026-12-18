import { ChevronDown, ChevronUp, FileAudio } from 'lucide-react';
import { MAX_TOTAL_VISIBLE_LINES } from '../lib/gameEngine';
import type { VisibleTranscriptLine } from '../types';

export interface TranscriptMemoProps {
  visibleLines: readonly VisibleTranscriptLine[];
  revealedCount: number;
  remainingExpansions: number;
  canExpandBefore: boolean;
  canExpandAfter: boolean;
  isGuessingPhase: boolean;
  onExpandBefore: () => void;
  onExpandAfter: () => void;
}

const SPEAKER_BADGE_STYLES = [
  'bg-precinct-navy text-precinct-evidence border-precinct-navy',
  'bg-precinct-folder text-precinct-navy border-precinct-navy/40',
  'bg-precinct-stamp-green/15 text-precinct-stamp-green border-precinct-stamp-green/40',
  'bg-precinct-stamp-red/15 text-precinct-stamp-red border-precinct-stamp-red/40',
  'bg-precinct-evidence/70 text-precinct-navy border-precinct-gold',
  'bg-precinct-navy-dark text-precinct-manila border-precinct-gold/60',
];

function getSpeakerBadgeClass(speakerSlot: number | null): string {
  if (speakerSlot === null) {
    return 'bg-precinct-rule/70 text-precinct-muted border-precinct-navy/25';
  }
  return (
    SPEAKER_BADGE_STYLES[speakerSlot % SPEAKER_BADGE_STYLES.length] ??
    SPEAKER_BADGE_STYLES[0]!
  );
}

export function TranscriptMemo({
  visibleLines,
  revealedCount,
  remainingExpansions,
  canExpandBefore,
  canExpandAfter,
  isGuessingPhase,
  onExpandBefore,
  onExpandAfter,
}: TranscriptMemoProps) {
  return (
    <section
      aria-labelledby="transcript-memo-heading"
      className="manila-ruled-paper overflow-hidden rounded-lg border-2 border-precinct-navy/25 shadow-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-precinct-navy/20 bg-precinct-folder/85 px-4 py-3">
        <div className="flex items-center gap-2">
          <FileAudio className="h-4 w-4 text-precinct-navy" aria-hidden="true" />
          <h2
            id="transcript-memo-heading"
            className="text-sm font-bold uppercase tracking-wider text-precinct-navy sm:text-base"
            style={{ fontFamily: 'var(--font-precinct-header)' }}
          >
            Form DD-99 &bull; Interrogation Tape Transcript
          </h2>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs">
          <span className="rounded border border-precinct-navy/25 bg-precinct-manila px-2 py-0.5 font-bold text-precinct-navy">
            📼 {revealedCount}/{MAX_TOTAL_VISIBLE_LINES} Lines
          </span>
          <span className="rounded border border-precinct-navy/20 bg-precinct-evidence/65 px-2 py-0.5 font-semibold text-precinct-navy">
            {remainingExpansions} Extra Left
          </span>
        </div>
      </div>

      {isGuessingPhase ? (
        <div className="border-b border-precinct-navy/15 bg-precinct-folder/40 px-4 py-2.5">
          <button
            type="button"
            onClick={onExpandBefore}
            disabled={!canExpandBefore}
            className="tactile-btn touch-target inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-precinct-navy/45 bg-precinct-manila/90 px-3 py-2 font-mono text-sm font-bold text-precinct-navy hover:border-precinct-navy hover:bg-precinct-evidence/35 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>+ Add Previous Line</span>
          </button>
        </div>
      ) : null}

      <ol role="list" className="divide-y divide-precinct-navy/12 px-4 py-2">
        {visibleLines.map((line) => (
          <li
            key={line.index}
            className={`py-3.5 ${
              line.isTargetLine
                ? '-mx-4 border-l-4 border-l-precinct-gold bg-precinct-evidence/20 px-4'
                : ''
            }`}
          >
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-xs font-bold uppercase tracking-wider ${getSpeakerBadgeClass(
                  line.speakerSlot,
                )}`}
              >
                {line.displaySpeaker}
              </span>

              {line.isTargetLine ? (
                <span className="rounded bg-precinct-evidence px-2 py-0.5 font-mono text-[0.68rem] font-bold uppercase tracking-wider text-precinct-navy">
                  Initial Evidence
                </span>
              ) : null}
            </div>

            <p className="font-mono text-[0.95rem] leading-relaxed text-precinct-ink sm:text-base">
              &ldquo;{line.text}&rdquo;
            </p>
          </li>
        ))}
      </ol>

      {isGuessingPhase ? (
        <div className="border-t border-precinct-navy/15 bg-precinct-folder/40 px-4 py-2.5">
          <button
            type="button"
            onClick={onExpandAfter}
            disabled={!canExpandAfter}
            className="tactile-btn touch-target inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-precinct-navy/45 bg-precinct-manila/90 px-3 py-2 font-mono text-sm font-bold text-precinct-navy hover:border-precinct-navy hover:bg-precinct-evidence/35 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>+ Add Next Line</span>
          </button>
        </div>
      ) : null}
    </section>
  );
}
