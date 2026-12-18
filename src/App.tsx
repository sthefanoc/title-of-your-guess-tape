import { Shield } from 'lucide-react';
import episodesData from './data/episodes.json';
import charactersData from './data/characters.json';
import { EPOCH_DATE_KEY, formatCaseNumber, getCaseNumberForDateKey, getUtcDateKey } from './lib/dateUtils';

export function App() {
  const todayKey = getUtcDateKey();
  const caseNumber = getCaseNumberForDateKey(todayKey);

  return (
    <div className="min-h-screen flex flex-col bg-precinct-desk text-precinct-ink">
      <a
        href="#main-case-file"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded focus:bg-precinct-navy focus:px-4 focus:py-2 focus:text-precinct-evidence focus:shadow-lg"
      >
        Skip to case file
      </a>

      <header className="bg-precinct-navy text-precinct-manila border-b-4 border-precinct-gold shadow-md">
        <div className="mx-auto max-w-3xl px-4 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Shield className="h-8 w-8 text-precinct-gold shrink-0" aria-hidden="true" />
            <div>
              <p className="text-xs uppercase tracking-widest text-precinct-evidence font-semibold">
                NYPD 99th Precinct &bull; Evidence Archive
              </p>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ fontFamily: 'var(--font-precinct-header)' }}>
                Title of Your Guess Tape
              </h1>
            </div>
          </div>
          <span className="inline-flex items-center rounded bg-precinct-evidence px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-precinct-navy">
            Case {formatCaseNumber(Math.max(1, caseNumber))}
          </span>
        </div>
      </header>

      <main id="main-case-file" className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <section
          aria-labelledby="dossier-status-heading"
          className="manila-ruled-paper rounded-lg border-2 border-precinct-navy/20 p-6 shadow-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-precinct-navy/20 pb-3 mb-4">
            <h2
              id="dossier-status-heading"
              className="text-lg font-bold uppercase tracking-wide text-precinct-navy"
              style={{ fontFamily: 'var(--font-precinct-header)' }}
            >
              Precinct Transcript Evidence Catalog Initialized
            </h2>
            <span className="text-xs font-mono text-precinct-muted">
              UTC Date: {todayKey} (Epoch {EPOCH_DATE_KEY})
            </span>
          </div>

          <p className="font-mono text-sm leading-relaxed text-precinct-ink mb-6">
            99th Precinct audio transcript database online. Ready for detective interrogation review across{' '}
            <strong>{episodesData.length}</strong> cataloged episodes and{' '}
            <strong>{charactersData.length}</strong> speaker-verified precinct personnel &amp; suspects.
          </p>

          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
            <div className="rounded border border-precinct-navy/15 bg-precinct-folder/60 p-3">
              <dt className="text-xs uppercase tracking-wider text-precinct-muted font-semibold">Seasons Indexed</dt>
              <dd className="mt-1 text-2xl font-bold text-precinct-navy font-mono">8</dd>
            </div>
            <div className="rounded border border-precinct-navy/15 bg-precinct-folder/60 p-3">
              <dt className="text-xs uppercase tracking-wider text-precinct-muted font-semibold">Episodes Cataloged</dt>
              <dd className="mt-1 text-2xl font-bold text-precinct-navy font-mono">{episodesData.length}</dd>
            </div>
            <div className="rounded border border-precinct-navy/15 bg-precinct-folder/60 p-3">
              <dt className="text-xs uppercase tracking-wider text-precinct-muted font-semibold">Verified Speakers</dt>
              <dd className="mt-1 text-2xl font-bold text-precinct-navy font-mono">{charactersData.length}</dd>
            </div>
          </dl>
        </section>
      </main>

      <footer className="border-t border-precinct-navy/15 bg-precinct-folder/70 py-4 text-center text-xs text-precinct-muted">
        <p>NYPD 99th Precinct Detective Bureau &bull; Daily Case File Archive</p>
      </footer>
    </div>
  );
}

export default App;
