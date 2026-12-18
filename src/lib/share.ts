import type { CaseGameState, DailyPuzzle } from '../types';
import { formatCaseNumber, formatShortDateKey } from './dateUtils';
import { MAX_GUESS_ATTEMPTS, MAX_TOTAL_VISIBLE_LINES } from './gameEngine';

export const DEFAULT_APP_URL = 'https://title-of-your-guess-tape.sthefano-ecd.workers.dev';

// Unicode Mathematical Sans-Serif Italic block (SMP U+1D608..U+1D63B)
const SANS_ITALIC_UPPER_A = 0x1d608; // '𝘈'
const SANS_ITALIC_LOWER_A = 0x1d622; // '𝘢'

/**
 * Converts ASCII Latin letters (A-Z, a-z) into Unicode Mathematical Sans-Serif Italic
 * code points (`U+1D608..U+1D63B`), preserving numbers, spaces, and punctuation.
 */
export function toUnicodeSansSerifItalic(text: string): string {
  let result = '';
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (code >= 65 && code <= 90) {
      result += String.fromCodePoint(SANS_ITALIC_UPPER_A + (code - 65));
    } else if (code >= 97 && code <= 122) {
      result += String.fromCodePoint(SANS_ITALIC_LOWER_A + (code - 97));
    } else {
      result += ch;
    }
  }
  return result;
}

function truncateQuoteAtWordBoundary(quote: string, maxChars: number = 140): string {
  const trimmed = quote.trim();
  if (trimmed.length <= maxChars) {
    return trimmed;
  }
  const sliced = trimmed.slice(0, maxChars - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cleanPrefix = (lastSpace >= 40 ? sliced.slice(0, lastSpace) : sliced).replace(
    /[.,;:!?-]+$/,
    '',
  );
  return `${cleanPrefix}…`;
}

export interface BuildShareReportOptions {
  appUrl?: string;
  maxQuoteChars?: number;
}

/**
 * Generates the Wordle-style spoiler-free NYPD 99th Precinct shareable case report.
 */
export function buildShareableCaseReport(
  puzzle: DailyPuzzle,
  state: CaseGameState,
  options: BuildShareReportOptions = {},
): string {
  const caseBadge = formatCaseNumber(Math.max(1, puzzle.caseNumber));
  const shortDate = formatShortDateKey(puzzle.dateKey, 'en-US');
  const triesSummary =
    state.episodeOutcome === 'won'
      ? `${state.attempts.length}/${MAX_GUESS_ATTEMPTS} tries`
      : `X/${MAX_GUESS_ATTEMPTS} tries`;

  const clippedQuote = truncateQuoteAtWordBoundary(
    puzzle.targetLine.text,
    options.maxQuoteChars ?? 140,
  );
  const italicQuote = `\u201C${toUnicodeSansSerifItalic(clippedQuote)}\u201D`;

  const attemptLines = state.attempts.map((attempt, index) => {
    const seasonSquare = attempt.seasonCorrect ? '🟩' : '🟥';
    const episodeSquare = attempt.episodeCorrect ? '🟩' : '🟥';
    return `Try ${index + 1}: 📼${attempt.revealedCount}/${MAX_TOTAL_VISIBLE_LINES} ${seasonSquare}${episodeSquare}`;
  });

  const reportLines: string[] = [
    `Title of Your Guess Tape ${caseBadge} (${shortDate}) — ${triesSummary}`,
    italicQuote,
    ...attemptLines,
  ];

  if (state.bonusOutcome === 'won') {
    reportLines.push('Bonus (Who said it): 🗣️🟩');
  } else if (state.bonusOutcome === 'lost') {
    reportLines.push('Bonus (Who said it): 🗣️🟥');
  }

  const resolvedUrl =
    options.appUrl ??
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : DEFAULT_APP_URL);
  reportLines.push(resolvedUrl);

  return reportLines.join('\n');
}

export interface NavigatorLike {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  userAgentData?: { mobile?: boolean };
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  clipboard?: { writeText?: (text: string) => Promise<void> };
}

/**
 * Detects whether the current device is a mobile/tablet touch device (including iPadOS 13+
 * reporting a desktop `Macintosh` User-Agent with `maxTouchPoints > 1`) capable of native Web Share.
 */
export function shouldUseNativeWebShare(
  text: string,
  nav: NavigatorLike | undefined = typeof navigator !== 'undefined'
    ? (navigator as NavigatorLike)
    : undefined,
): boolean {
  if (!nav || typeof nav.share !== 'function') {
    return false;
  }

  const ua = nav.userAgent ?? '';
  const isMobileUa =
    nav.userAgentData?.mobile === true ||
    /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua);
  const isIpadDesktopMode =
    (/Macintosh/i.test(ua) || nav.platform === 'MacIntel') &&
    (nav.maxTouchPoints ?? 0) > 1;

  if (!isMobileUa && !isIpadDesktopMode) {
    return false;
  }

  if (typeof nav.canShare === 'function') {
    try {
      return nav.canShare({ text });
    } catch {
      return false;
    }
  }

  return true;
}

/**
 * Legacy synchronous `document.execCommand('copy')` fallback preserving keyboard focus.
 */
export function legacyExecCommandCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }

  const previousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.cssText = 'position:fixed;inset-block-start:0;opacity:0;pointer-events:none';
  document.body.append(textarea);
  textarea.select();

  try {
    return typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    return false;
  } finally {
    textarea.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export type ShareExecutionOutcome =
  | { method: 'web-share'; ok: true }
  | { method: 'web-share'; ok: false; cancelled: true }
  | { method: 'clipboard'; ok: true }
  | { method: 'clipboard'; ok: false; cancelled: false };

/**
 * Shares the case report using native OS Web Share on mobile/tablet/iPadOS devices,
 * or copies to clipboard (`navigator.clipboard.writeText` -> `execCommand('copy')`) on desktop.
 */
export async function shareOrCopyCaseReport(
  text: string,
  nav: NavigatorLike | undefined = typeof navigator !== 'undefined'
    ? (navigator as NavigatorLike)
    : undefined,
): Promise<ShareExecutionOutcome> {
  if (shouldUseNativeWebShare(text, nav) && nav?.share) {
    try {
      await nav.share({ text });
      return { method: 'web-share', ok: true };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { method: 'web-share', ok: false, cancelled: true };
      }
      // Fall through to clipboard copy if Web Share failed for a non-user-abort reason
    }
  }

  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(text);
      return { method: 'clipboard', ok: true };
    } catch {
      // Fall through to legacy execCommand copy
    }
  }

  if (legacyExecCommandCopy(text)) {
    return { method: 'clipboard', ok: true };
  }

  return { method: 'clipboard', ok: false, cancelled: false };
}
