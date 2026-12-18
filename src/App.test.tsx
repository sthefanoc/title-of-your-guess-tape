import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { clearPuzzleLoaderCache, packPuzzlePointer } from './lib/puzzleLoader';
import type { EpisodeMetadata, SeasonBundle } from './types';

const MOCK_EPISODES: EpisodeMetadata[] = [
  {
    season: 1,
    episode: 1,
    code: 'S01E01',
    title: 'Pilot',
    airDate: '2013-09-17',
    director: 'Phil Lord & Christopher Miller',
    writers: 'Dan Goor & Michael Schur',
    imdbRating: 8.4,
    lineCount: 15,
    speakerAttributionRate: 1,
  },
  {
    season: 5,
    episode: 10,
    code: 'S05E10',
    title: 'Game Night',
    airDate: '2017-12-12',
    director: 'Tristram Shapeero',
    writers: 'Justin Noble & Carly Hallam Tosh',
    imdbRating: 8.8,
    lineCount: 15,
    speakerAttributionRate: 1,
  },
  {
    season: 5,
    episode: 14,
    code: 'S05E14',
    title: 'The Box',
    airDate: '2018-04-01',
    director: 'Claire Scanlon',
    writers: 'Luke Del Tredici',
    imdbRating: 9.6,
    lineCount: 15,
    speakerAttributionRate: 1,
  },
  {
    season: 6,
    episode: 1,
    code: 'S06E01',
    title: 'Honeymoon',
    airDate: '2019-01-10',
    director: 'Giovani Lampassi',
    writers: 'Neil Campbell',
    imdbRating: 8.4,
    lineCount: 15,
    speakerAttributionRate: 1,
  },
];

const SEASON_5_BUNDLE: SeasonBundle = {
  season: 5,
  episodes: [
    {
      season: 5,
      episode: 14,
      title: 'The Box',
      lines: [
        { index: 0, speaker: 'Holt', text: 'Line 0 context.', scene: 0 },
        { index: 1, speaker: 'Jake', text: 'Line 1 context.', scene: 0 },
        { index: 2, speaker: 'Holt', text: 'Line 2 context.', scene: 0 },
        { index: 3, speaker: 'Jake', text: 'Line 3 context.', scene: 0 },
        { index: 4, speaker: 'Holt', text: 'I told you not to lie to the suspect!', scene: 0 },
        {
          index: 5,
          speaker: 'Jake',
          text: 'That is right, Philip, I am about to monologue, son.',
          scene: 0,
        },
        {
          index: 6,
          speaker: 'Philip Davidson',
          text: 'Better make it quick, Detective. You only have eight minutes.',
          scene: 0,
        },
        { index: 7, speaker: 'Jake', text: 'Line 7 context.', scene: 0 },
        { index: 8, speaker: 'Holt', text: 'Oh damn. Oh damn. OH DAMN!', scene: 0 },
        { index: 9, speaker: 'Jake', text: 'And that is three oh damns!', scene: 0 },
        { index: 10, speaker: 'Holt', text: 'Case closed.', scene: 0 },
      ],
    },
  ],
};

const SEASON_6_BUNDLE: SeasonBundle = {
  season: 6,
  episodes: [
    {
      season: 6,
      episode: 1,
      title: 'Honeymoon',
      lines: Array.from({ length: 12 }, (_, index) => ({
        index,
        speaker: index % 2 === 0 ? 'Holt' : 'Jake',
        text:
          index === 5
            ? 'This sea bass is cold, just like the hands of fate.'
            : `Honeymoon context line ${index}.`,
        scene: 0,
      })),
    },
  ],
};

function createMockFetcher() {
  const schedule = [packPuzzlePointer(5, 14, 5), packPuzzlePointer(6, 1, 5)];
  return vi.fn(async (url: string) => {
    if (url.endsWith('data/puzzles.json')) {
      return new Response(JSON.stringify(schedule), { status: 200 });
    }
    if (url.endsWith('data/season-5.json')) {
      return new Response(JSON.stringify(SEASON_5_BUNDLE), { status: 200 });
    }
    if (url.endsWith('data/season-6.json')) {
      return new Response(JSON.stringify(SEASON_6_BUNDLE), { status: 200 });
    }
    return new Response('Not found', { status: 404 });
  });
}

describe('App core episode guessing game integration', () => {
  afterEach(() => {
    window.localStorage.clear();
    clearPuzzleLoaderCache();
    vi.restoreAllMocks();
  });

  it('plays through line expansions, duplicate rejection, feedback stamps, localStorage persistence, and solving', async () => {
    const user = userEvent.setup();
    const loaderOptions = {
      baseUrl: '/',
      fetcher: createMockFetcher(),
      episodes: MOCK_EPISODES,
    };

    const { unmount } = render(
      <App initialDateKey="2026-01-01" loaderOptions={loaderOptions} />,
    );

    // Wait for Case #001 transcript to render with masked SPEAKER A
    const main = screen.getByRole('main');
    expect(await within(main).findByText(/I am about to monologue, son/i)).toBeInTheDocument();
    expect(screen.getByText('Case #001')).toBeInTheDocument();
    expect(within(main).getByText('SPEAKER A')).toBeInTheDocument();
    expect(within(main).queryByText('Jake')).not.toBeInTheDocument();

    // Expand 1 previous line (Holt -> SPEAKER B) and 1 next line (Philip -> SPEAKER C)
    await user.click(within(main).getByRole('button', { name: /\+ add previous line/i }));
    await user.click(within(main).getByRole('button', { name: /\+ add next line/i }));

    expect(within(main).getByText(/I told you not to lie to the suspect/i)).toBeInTheDocument();
    expect(within(main).getByText(/You only have eight minutes/i)).toBeInTheDocument();
    expect(within(main).getByText('SPEAKER B')).toBeInTheDocument();
    expect(within(main).getByText('SPEAKER C')).toBeInTheDocument();
    expect(within(main).getByText(/3\/6 Lines/i)).toBeInTheDocument();

    // Try 1: Season 5, Episode 10 ("Game Night") -> Correct Season, Wrong Episode
    await user.selectOptions(screen.getByLabelText(/^season$/i), '5');
    await user.selectOptions(screen.getByLabelText(/^episode$/i), '10');
    await user.click(screen.getByRole('button', { name: /submit case guess/i }));

    expect(within(main).getByText(/S05E10 — Game Night/i)).toBeInTheDocument();
    expect(within(main).getByText(/🟩 Correct Season/i)).toBeInTheDocument();
    expect(within(main).getByText(/🟥 Wrong Episode/i)).toBeInTheDocument();

    // Duplicate submission of S05E10 shows accessible alert without consuming Try 2
    await user.click(screen.getByRole('button', { name: /submit case guess/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/already investigated S05E10/i);
    expect(screen.getByText('1/3 Filed')).toBeInTheDocument();

    // Unmount and remount to verify localStorage hydration restores lines & Try 1
    unmount();
    render(<App initialDateKey="2026-01-01" loaderOptions={loaderOptions} />);

    const remountedMain = screen.getByRole('main');
    expect(await within(remountedMain).findByText(/S05E10 — Game Night/i)).toBeInTheDocument();
    expect(within(remountedMain).getByText(/3\/6 Lines/i)).toBeInTheDocument();

    // Try 2: Select Season 5, Episode 14 ("The Box") -> Wins & unmasks real speakers!
    await user.selectOptions(screen.getByLabelText(/^season$/i), '5');
    await user.selectOptions(screen.getByLabelText(/^episode$/i), '14');
    await user.click(screen.getByRole('button', { name: /submit case guess/i }));

    expect(await screen.findByRole('heading', { name: /nine-nine! case solved/i })).toBeInTheDocument();
    expect(screen.getByText('Holt')).toBeInTheDocument();
    expect(screen.getByText('Philip Davidson')).toBeInTheDocument();
  });

  it('opens and dismisses HowToPlayDialog and surfaces midnight rollover banner when a game is in progress', async () => {
    const user = userEvent.setup();
    let clock = new Date('2026-01-01T23:50:00.000Z');
    const loaderOptions = {
      baseUrl: '/',
      fetcher: createMockFetcher(),
      episodes: MOCK_EPISODES,
    };

    render(
      <App
        initialDateKey="2026-01-01"
        loaderOptions={loaderOptions}
        now={() => clock}
      />,
    );

    expect(await screen.findByText(/I am about to monologue, son/i)).toBeInTheDocument();

    // Open and close How to Play modal
    await user.click(screen.getByRole('button', { name: /how to play/i }));
    expect(screen.getByRole('heading', { level: 1, name: /how to play/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /got it — nine-nine/i }));

    // Interact with the puzzle (reveal 1 extra line), then wake after UTC midnight
    await user.click(screen.getByRole('button', { name: /\+ add previous line/i }));
    clock = new Date('2026-01-02T00:05:00.000Z');
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    // Because player was mid-investigation, shows Midnight Precinct Dispatch banner
    expect(await screen.findByText(/Midnight Precinct Dispatch/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /open today’s case/i }));

    await waitFor(() => {
      expect(screen.getByText('Case #002')).toBeInTheDocument();
    });
    expect(await screen.findByText(/This sea bass is cold/i)).toBeInTheDocument();
  });

  it('auto-advances across UTC midnight rollover when untouched and clamps episode selection across seasons of different lengths', async () => {
    const user = userEvent.setup();
    let clock = new Date('2026-01-01T23:59:00.000Z');
    const extendedEpisodes: EpisodeMetadata[] = [
      ...MOCK_EPISODES,
      {
        season: 2,
        episode: 23,
        code: 'S02E23',
        title: 'Johnny and Dora',
        airDate: '2015-05-17',
        director: 'Dean Holland',
        writers: 'Luke Del Tredici',
        imdbRating: 8.9,
        lineCount: 15,
        speakerAttributionRate: 1,
      },
    ];

    const loaderOptions = {
      baseUrl: '/',
      fetcher: createMockFetcher(),
      episodes: extendedEpisodes,
    };

    render(
      <App
        initialDateKey="2026-01-01"
        loaderOptions={loaderOptions}
        now={() => clock}
      />,
    );

    expect(await screen.findByText(/I am about to monologue, son/i)).toBeInTheDocument();

    // Select Season 2, Episode 23, then switch to Season 6 (only Episode 1 in mock) -> clamps to Episode 1!
    const seasonSelect = screen.getByLabelText(/^season$/i) as HTMLSelectElement;
    const episodeSelect = screen.getByLabelText(/^episode$/i) as HTMLSelectElement;

    await user.selectOptions(seasonSelect, '2');
    await user.selectOptions(episodeSelect, '23');
    expect(episodeSelect.value).toBe('23');

    await user.selectOptions(seasonSelect, '6');
    expect(episodeSelect.value).toBe('1');

    // Because player still has not revealed lines or submitted an attempt, midnight wake auto-advances to Case #002
    clock = new Date('2026-01-02T00:01:00.000Z');
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    await waitFor(() => {
      expect(screen.getByText('Case #002')).toBeInTheDocument();
    });
    expect(screen.queryByText(/Midnight Precinct Dispatch/i)).not.toBeInTheDocument();
    expect(await screen.findByText(/This sea bass is cold/i)).toBeInTheDocument();
  });
});
