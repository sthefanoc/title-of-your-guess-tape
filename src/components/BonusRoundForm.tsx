import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { CheckCircle2, Sparkles, UserCheck, XCircle } from 'lucide-react';
import { searchCharacters } from '../lib/characters';
import { MAX_GUESS_ATTEMPTS } from '../lib/gameEngine';
import type { CharacterEntry, EpisodeOutcome } from '../types';

export interface BonusRoundFormProps {
  startingQuote: string;
  episodeOutcome: EpisodeOutcome;
  attemptsUsed: number;
  characters?: readonly CharacterEntry[];
  onSubmitBonusGuess: (characterInput: string) => { accepted: boolean; error?: string };
}

/**
 * Accessible WAI-ARIA 1.2 Editable Combobox with List Autocomplete for the
 * "Guess Who Said That Line" character bonus round.
 *
 * Keeps all speakers masked (`SPEAKER A`, `SPEAKER B`, ...) until submission.
 */
export function BonusRoundForm({
  startingQuote,
  episodeOutcome,
  attemptsUsed,
  characters,
  onSubmitBonusGuess,
}: BonusRoundFormProps) {
  const inputId = useId();
  const listboxId = useId();
  const hintId = useId();
  const errorId = useId();
  const optionIdPrefix = useId();

  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [validationError, setValidationError] = useState<string | null>(null);

  const suggestions = useMemo(
    () => searchCharacters(query, 8, characters),
    [characters, query],
  );

  const showListbox = isOpen && suggestions.length > 0;
  const activeOptionId =
    showListbox && activeIndex >= 0 && activeIndex < suggestions.length
      ? `${optionIdPrefix}-opt-${activeIndex}`
      : undefined;

  // Keep keyboard-highlighted option scrolled into view inside the overflow listbox
  useEffect(() => {
    if (!activeOptionId) return;
    const activeEl = document.getElementById(activeOptionId);
    activeEl?.scrollIntoView?.({ block: 'nearest' });
  }, [activeOptionId]);

  // Close popup when clicking outside the combobox container
  useEffect(() => {
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
    };
  }, []);

  const selectCharacterName = (canonicalName: string) => {
    setQuery(canonicalName);
    setIsOpen(false);
    setActiveIndex(-1);
    setValidationError(null);
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Guard against interrupting active CJK/IME character composition (including Safari keyCode 229)
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(suggestions.length > 0 ? 0 : -1);
      } else if (suggestions.length > 0) {
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(suggestions.length > 0 ? suggestions.length - 1 : -1);
      } else if (suggestions.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
      }
      return;
    }

    if (event.key === 'Escape') {
      if (isOpen) {
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
        setActiveIndex(-1);
      }
      return;
    }

    if (event.key === 'Enter') {
      if (showListbox && activeIndex >= 0 && suggestions[activeIndex]) {
        event.preventDefault();
        selectCharacterName(suggestions[activeIndex].entry.canonical);
      }
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = onSubmitBonusGuess(query);
    if (!result.accepted) {
      setValidationError(result.error ?? 'Select a valid character from the roster.');
      inputRef.current?.focus();
      return;
    }
    setValidationError(null);
    setIsOpen(false);
  };

  return (
    <section
      aria-labelledby="bonus-round-heading"
      className="rounded-lg border-2 border-precinct-gold bg-precinct-manila p-4 shadow-md sm:p-5"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-precinct-navy/15 pb-3">
        <div className="flex items-center gap-2">
          {episodeOutcome === 'won' ? (
            <CheckCircle2 className="h-5 w-5 shrink-0 text-precinct-stamp-green" aria-hidden="true" />
          ) : (
            <XCircle className="h-5 w-5 shrink-0 text-precinct-stamp-red" aria-hidden="true" />
          )}
          <span
            className={`font-mono text-xs font-bold uppercase tracking-wider ${
              episodeOutcome === 'won'
                ? 'text-precinct-stamp-green'
                : 'text-precinct-stamp-red'
            }`}
          >
            {episodeOutcome === 'won'
              ? `Episode Identified in ${attemptsUsed}/${MAX_GUESS_ATTEMPTS} Tries`
              : 'Episode Attempts Exhausted • Bonus Recovery Available'}
          </span>
        </div>

        <span className="inline-flex items-center gap-1 rounded bg-precinct-evidence px-2.5 py-0.5 font-mono text-xs font-bold uppercase tracking-wider text-precinct-navy">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Bonus Round</span>
        </span>
      </div>

      <h2
        id="bonus-round-heading"
        className="text-lg font-bold uppercase tracking-wide text-precinct-navy"
        style={{ fontFamily: 'var(--font-precinct-header)' }}
      >
        Guess Who Said That Line
      </h2>

      <p id={hintId} className="mt-1 text-sm text-precinct-muted">
        Identify <strong className="font-mono text-precinct-navy">SPEAKER A</strong> from the
        initial evidence quote to build your <strong>Character Streak</strong> and unseal the full
        case dossier:
      </p>

      <blockquote className="my-3.5 rounded border-l-4 border-precinct-gold bg-precinct-folder/55 px-3.5 py-2.5 font-mono text-sm italic text-precinct-ink">
        &ldquo;{startingQuote}&rdquo;
      </blockquote>

      <form onSubmit={handleSubmit} aria-labelledby="bonus-round-heading" noValidate>
        <div ref={containerRef} className="relative">
          <label
            htmlFor={inputId}
            className="mb-1 block text-xs font-bold uppercase tracking-wider text-precinct-navy"
          >
            Character Name or Alias
          </label>

          <input
            ref={inputRef}
            id={inputId}
            name="characterGuess"
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showListbox}
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-invalid={validationError ? 'true' : undefined}
            aria-describedby={validationError ? errorId : hintId}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="e.g. Holt, Velvet Thunder, Doug Judy, The Pontiac Bandit…"
            value={query}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
              setActiveIndex(0);
              setValidationError(null);
            }}
            onKeyDown={handleKeyDown}
            className="touch-target min-h-11 w-full rounded-md border-2 border-precinct-navy/40 bg-precinct-manila px-3.5 py-2.5 text-base font-medium text-precinct-ink shadow-xs placeholder:text-precinct-muted/70 hover:border-precinct-navy"
          />

          {showListbox ? (
            <ul
              id={listboxId}
              role="listbox"
              aria-label="99th Precinct character suggestions"
              className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-md border-2 border-precinct-navy bg-precinct-manila py-1 shadow-xl"
            >
              {suggestions.map((item, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <li
                    key={item.entry.canonical}
                    id={`${optionIdPrefix}-opt-${idx}`}
                    role="option"
                    aria-selected={isSelected}
                    onPointerDown={(e) => {
                      // Prevent input blur before selection runs
                      e.preventDefault();
                    }}
                    onClick={() => selectCharacterName(item.entry.canonical)}
                    className={`cursor-pointer px-3.5 py-2.5 text-sm ${
                      isSelected
                        ? 'bg-precinct-navy text-precinct-evidence'
                        : 'text-precinct-ink hover:bg-precinct-folder'
                    }`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-bold">{item.entry.canonical}</span>
                      {item.entry.fullName !== item.entry.canonical ? (
                        <span
                          className={`font-mono text-xs ${
                            isSelected ? 'text-precinct-manila/85' : 'text-precinct-muted'
                          }`}
                        >
                          {item.entry.fullName}
                        </span>
                      ) : null}
                    </div>
                    {item.matchedAlias ? (
                      <p
                        className={`mt-0.5 font-mono text-xs ${
                          isSelected ? 'text-precinct-evidence/90' : 'text-precinct-muted'
                        }`}
                      >
                        Matched alias: &ldquo;{item.matchedAlias}&rdquo;
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>

        {validationError ? (
          <p
            id={errorId}
            role="alert"
            className="mt-3 rounded border border-precinct-stamp-red/40 bg-precinct-stamp-red/10 px-3 py-2 text-sm font-medium text-precinct-stamp-red"
          >
            {validationError}
          </p>
        ) : null}

        <div className="mt-4">
          <button
            type="submit"
            className="tactile-btn touch-target inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border-2 border-precinct-navy bg-precinct-navy px-4 py-2.5 text-base font-bold text-precinct-evidence shadow-sm hover:bg-precinct-navy-dark"
          >
            <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Submit Character Guess</span>
          </button>
        </div>
      </form>
    </section>
  );
}
