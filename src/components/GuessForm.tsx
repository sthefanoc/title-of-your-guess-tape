import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import { MAX_GUESS_ATTEMPTS, isDuplicateGuess } from '../lib/gameEngine';
import type { EpisodeMetadata, GuessAttempt } from '../types';

export interface GuessFormProps {
  episodes: readonly EpisodeMetadata[];
  attempts: readonly GuessAttempt[];
  disabled?: boolean;
  onSubmitGuess: (season: number, episode: number) => { accepted: boolean; error?: string };
}

export function GuessForm({
  episodes,
  attempts,
  disabled = false,
  onSubmitGuess,
}: GuessFormProps) {
  const seasonSelectId = useId();
  const episodeSelectId = useId();
  const errorMessageId = useId();
  const episodeSelectRef = useRef<HTMLSelectElement | null>(null);

  const seasons = useMemo(() => {
    const unique = new Set<number>();
    for (const ep of episodes) {
      unique.add(ep.season);
    }
    return [...unique].toSorted((a, b) => a - b);
  }, [episodes]);

  const [selectedSeason, setSelectedSeason] = useState<number>(() => {
    const matchedSeason = attempts.findLast((a) => a.seasonCorrect)?.season;
    return matchedSeason ?? seasons[0] ?? 1;
  });
  const [selectedEpisode, setSelectedEpisode] = useState<number>(1);
  const [validationError, setValidationError] = useState<string | null>(null);

  const episodesInSelectedSeason = useMemo(
    () =>
      episodes
        .filter((ep) => ep.season === selectedSeason)
        .toSorted((a, b) => a.episode - b.episode),
    [episodes, selectedSeason],
  );

  // Ensure selectedEpisode always stays valid when season changes or new puzzle mounts
  useEffect(() => {
    const existsInSeason = episodesInSelectedSeason.some(
      (ep) => ep.episode === selectedEpisode,
    );
    if (!existsInSeason) {
      const firstUntried = episodesInSelectedSeason.find(
        (ep) => !isDuplicateGuess({ attempts: [...attempts] }, ep.season, ep.episode),
      );
      setSelectedEpisode(
        firstUntried?.episode ?? episodesInSelectedSeason[0]?.episode ?? 1,
      );
    }
  }, [attempts, episodesInSelectedSeason, selectedEpisode]);

  const handleSeasonChange = (nextSeason: number) => {
    setSelectedSeason(nextSeason);
    setValidationError(null);

    const seasonEps = episodes
      .filter((ep) => ep.season === nextSeason)
      .toSorted((a, b) => a.episode - b.episode);
    const firstUntried = seasonEps.find(
      (ep) => !isDuplicateGuess({ attempts: [...attempts] }, ep.season, ep.episode),
    );
    setSelectedEpisode(firstUntried?.episode ?? seasonEps[0]?.episode ?? 1);
  };

  const handleEpisodeChange = (nextEpisode: number) => {
    setSelectedEpisode(nextEpisode);
    setValidationError(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled) return;

    const result = onSubmitGuess(selectedSeason, selectedEpisode);
    if (!result.accepted) {
      setValidationError(result.error ?? 'Unable to submit guess.');
      episodeSelectRef.current?.focus();
      return;
    }

    setValidationError(null);
  };

  const currentAttemptNumber = Math.min(MAX_GUESS_ATTEMPTS, attempts.length + 1);

  return (
    <section
      aria-labelledby="guess-form-heading"
      className="rounded-lg border-2 border-precinct-navy/25 bg-precinct-manila p-4 shadow-md sm:p-5"
    >
      <div className="mb-3.5 flex items-center justify-between gap-2 border-b border-precinct-navy/15 pb-2.5">
        <h2
          id="guess-form-heading"
          className="text-base font-bold uppercase tracking-wider text-precinct-navy"
          style={{ fontFamily: 'var(--font-precinct-header)' }}
        >
          File Case Identification
        </h2>
        <span className="font-mono text-xs font-semibold text-precinct-muted">
          Attempt {currentAttemptNumber} of {MAX_GUESS_ATTEMPTS}
        </span>
      </div>

      <form onSubmit={handleSubmit} aria-labelledby="guess-form-heading" noValidate>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
          <div className="flex flex-col gap-1 sm:col-span-4">
            <label
              htmlFor={seasonSelectId}
              className="text-xs font-bold uppercase tracking-wider text-precinct-navy"
            >
              Season
            </label>
            <select
              id={seasonSelectId}
              name="season"
              value={selectedSeason}
              disabled={disabled}
              onChange={(e) => handleSeasonChange(Number(e.target.value))}
              className="touch-target min-h-11 w-full rounded-md border-2 border-precinct-navy/35 bg-precinct-manila px-3 py-2 text-base font-medium text-precinct-ink shadow-xs hover:border-precinct-navy disabled:cursor-not-allowed disabled:opacity-50"
            >
              {seasons.map((seasonNum) => (
                <option key={seasonNum} value={seasonNum}>
                  Season {seasonNum}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1 sm:col-span-8">
            <label
              htmlFor={episodeSelectId}
              className="text-xs font-bold uppercase tracking-wider text-precinct-navy"
            >
              Episode
            </label>
            <select
              ref={episodeSelectRef}
              id={episodeSelectId}
              name="episode"
              value={selectedEpisode}
              disabled={disabled}
              aria-invalid={validationError ? 'true' : undefined}
              aria-describedby={validationError ? errorMessageId : undefined}
              onChange={(e) => handleEpisodeChange(Number(e.target.value))}
              className="touch-target min-h-11 w-full rounded-md border-2 border-precinct-navy/35 bg-precinct-manila px-3 py-2 text-base font-medium text-precinct-ink shadow-xs hover:border-precinct-navy disabled:cursor-not-allowed disabled:opacity-50"
            >
              {episodesInSelectedSeason.map((ep) => {
                const alreadyGuessed = isDuplicateGuess(
                  { attempts: [...attempts] },
                  ep.season,
                  ep.episode,
                );
                const epCode = `E${String(ep.episode).padStart(2, '0')}`;
                return (
                  <option key={ep.code} value={ep.episode}>
                    {epCode} — {ep.title}
                    {alreadyGuessed ? ' (Already tried)' : ''}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {validationError ? (
          <p
            id={errorMessageId}
            role="alert"
            className="mt-3 rounded border border-precinct-stamp-red/40 bg-precinct-stamp-red/10 px-3 py-2 text-sm font-medium text-precinct-stamp-red"
          >
            {validationError}
          </p>
        ) : null}

        <div className="mt-4">
          <button
            type="submit"
            disabled={disabled}
            className="tactile-btn touch-target inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border-2 border-precinct-navy bg-precinct-navy px-4 py-2.5 text-base font-bold text-precinct-evidence shadow-sm hover:bg-precinct-navy-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Submit Case Guess</span>
          </button>
        </div>
      </form>
    </section>
  );
}
