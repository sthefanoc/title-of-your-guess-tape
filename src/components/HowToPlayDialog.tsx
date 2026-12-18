import { ModalDialog } from './ModalDialog';

export interface HowToPlayDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export function HowToPlayDialog({ isOpen, onClose }: HowToPlayDialogProps) {
  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      eyebrow="NYPD 99th Precinct • Standard Operating Procedure"
      title="How to Play"
    >
      <div className="space-y-4 text-sm leading-relaxed text-precinct-ink">
        <p>
          Identify the <em>Brooklyn Nine-Nine</em> episode from an anonymized interrogation tape
          transcript in <strong>3 tries or fewer</strong>, then name who spoke the starting line.
        </p>

        <ol className="list-decimal space-y-2.5 pl-5">
          <li>
            <strong>Read the Starting Quote:</strong> Every daily case opens with{' '}
            <strong>1 line of dialogue</strong> (1/6). Speaker names remain masked in reveal order
            as{' '}
            <code className="rounded bg-precinct-folder px-1.5 py-0.5 font-mono text-xs font-bold text-precinct-navy">
              SPEAKER A
            </code>
            ,{' '}
            <code className="rounded bg-precinct-folder px-1.5 py-0.5 font-mono text-xs font-bold text-precinct-navy">
              SPEAKER B
            </code>
            , and so on through both phases.
          </li>
          <li>
            <strong>Expand the Tape (Optional):</strong> Use{' '}
            <strong>+ Add Previous Line</strong> or <strong>+ Add Next Line</strong> to reveal up to{' '}
            <strong>5 extra context lines</strong> (6/6 sentences max) in any combination before
            or after the initial quote.
          </li>
          <li>
            <strong>File Up to 3 Episode Guesses:</strong> Choose a <strong>Season</strong> and{' '}
            <strong>Episode</strong>. Each attempt records how many lines were revealed and displays
            feedback for Season and Episode.
          </li>
          <li>
            <strong>Bonus Round &amp; Dual Streaks:</strong> After solving the episode (or using all
            3 tries), guess <strong>who said the initial quote</strong> by canonical name or alias
            (e.g. <em>Velvet Thunder</em> or <em>The Pontiac Bandit</em>) to unseal the Complete
            Case Dossier and build separate <strong>Episode</strong> and <strong>Character</strong>{' '}
            streaks.
          </li>
        </ol>

        <div className="rounded-md border border-precinct-navy/20 bg-precinct-folder/60 p-3.5">
          <h2
            className="mb-2 text-xs font-bold uppercase tracking-wider text-precinct-navy"
            style={{ fontFamily: 'var(--font-precinct-header)' }}
          >
            Evidence Stamp Legend
          </h2>
          <div className="space-y-2 font-mono text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-precinct-navy/15 bg-precinct-manila px-2.5 py-2">
              <span className="font-bold text-precinct-navy">Try 1 • S05E10 — Game Night</span>
              <div className="flex items-center gap-1.5">
                <span className="rounded bg-precinct-folder px-1.5 py-0.5 font-semibold text-precinct-navy">
                  📼 3/6
                </span>
                <span className="rounded bg-precinct-stamp-green/15 px-1.5 py-0.5 font-bold text-precinct-stamp-green">
                  🟩 Season
                </span>
                <span className="rounded bg-precinct-stamp-red/15 px-1.5 py-0.5 font-bold text-precinct-stamp-red">
                  🟥 Episode
                </span>
              </div>
            </div>
            <p className="font-sans text-xs text-precinct-muted">
              Green indicates a match (Season 5 is right); red indicates a mismatch (Game Night is
              not the target episode).
            </p>
          </div>
        </div>

        <p className="text-xs text-precinct-muted">
          A fresh 99th Precinct case file is unsealed daily at <strong>00:00 UTC</strong>.
        </p>

        <div className="pt-1">
          <button
            type="button"
            onClick={onClose}
            className="tactile-btn touch-target inline-flex min-h-11 w-full items-center justify-center rounded-md border-2 border-precinct-navy bg-precinct-navy px-4 py-2.5 font-semibold text-precinct-evidence shadow-sm hover:bg-precinct-navy-dark"
          >
            Got It — Nine-Nine!
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
