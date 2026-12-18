import { Coffee, ExternalLink } from 'lucide-react';
import { tipJarUrl } from '../lib/tipJar';

export function SupportLink() {
  return (
    <a
      href={tipJarUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="touch-target inline-flex min-h-11 max-w-full items-center gap-2 rounded px-2 text-sm font-semibold text-precinct-navy underline underline-offset-4 hover:bg-precinct-evidence/50 focus-visible:outline-precinct-navy"
    >
      <Coffee size={16} aria-hidden="true" />
      <span>Buy the squad a coffee on Ko-fi (optional)</span>
      <ExternalLink size={14} aria-hidden="true" />
      <span className="sr-only">Opens in a new tab</span>
    </a>
  );
}
