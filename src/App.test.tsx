import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tipJarUrl } from './lib/tipJar';
import { STORAGE_KEY, readPersistedStore } from './lib/storage';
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

function expectSupport(completed: boolean) {
  const links = screen.getAllByRole('link', { name: /buy the squad a coffee on Ko-fi.*new tab/i });
  expect(links).toHaveLength(completed ? 2 : 1);
  for (const link of links) {
    expect(link).toHaveAttribute('href', tipJarUrl);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
  expect(screen.getByRole('contentinfo')).toContainElement(links.at(-1)!);
  expect(screen.queryAllByRole('heading', { name: 'Precinct Breakroom' })).toHaveLength(
    completed ? 1 : 0,
  );
  expect(document.querySelector('iframe, script[src*="ko-fi"]')).toBeNull();
}

describe('App episode guessing, character bonus round, dual streaks, and sharing', () => {
  afterEach(() => {
    window.localStorage.clear();
    clearPuzzleLoaderCache();
    vi.restoreAllMocks();
  });

  it('keeps speakers masked through the bonus round, then unmasks dossier, updates dual streaks, and copies share report', async () => {
    const user = userEvent.setup();
    const writeTextSpy = vi.fn(async () => {});
    Object.defineProperty(window.navigator, 'clipboard', {
      value: { writeText: writeTextSpy },
      configurable: true,
    });

    const loaderOptions = {
      baseUrl: '/',
      fetcher: createMockFetcher(),
      episodes: MOCK_EPISODES,
    };

    const { unmount } = render(
      <App initialDateKey="2026-01-01" loaderOptions={loaderOptions} />,
    );

    const main = screen.getByRole('main');
    expect(await within(main).findByText(/I am about to monologue, son/i)).toBeInTheDocument();
    expect(within(main).getByText('SPEAKER A')).toBeInTheDocument();

    expectSupport(false);
    // Expand 1 previous line (Holt -> SPEAKER B) and 1 next line (Philip -> SPEAKER C)
    await user.click(within(main).getByRole('button', { name: /\+ add previous line/i }));
    await user.click(within(main).getByRole('button', { name: /\+ add next line/i }));

    // Try 1: S05E10 ("Game Night") -> right season, wrong episode
    await user.selectOptions(within(main).getByLabelText(/^season$/i), '5');
    await user.selectOptions(within(main).getByLabelText(/^episode$/i), '10');
    await user.click(within(main).getByRole('button', { name: /submit case guess/i }));
    expect(within(main).getByText(/S05E10 — Game Night/i)).toBeInTheDocument();

    // Try 2: S05E14 ("The Box") -> solves episode and enters Bonus Round!
    await user.selectOptions(within(main).getByLabelText(/^episode$/i), '14');
    await user.click(within(main).getByRole('button', { name: /submit case guess/i }));

    // Bonus Round is now active, AND speakers in transcript MUST STILL BE MASKED!
    expect(
      await within(main).findByRole('heading', { name: /guess who said that line/i }),
    ).toBeInTheDocument();
    expect(within(main).getAllByText('SPEAKER A').length).toBeGreaterThanOrEqual(1);
    expect(within(main).queryByText('Philip Davidson')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Archive' }));
    expect(screen.getByText('Bonus Pending')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Case #001/ }));

    // Unmount & remount mid-bonus-round to verify persistence
    unmount();
    render(<App initialDateKey="2026-01-01" loaderOptions={loaderOptions} />);
    const remountedMain = screen.getByRole('main');
    const combobox = await within(remountedMain).findByRole('combobox', {
      name: /character name or alias/i,
    });

    expectSupport(false);
    // Type full alias "Detective Jake Peralta" and submit bonus guess
    await user.type(combobox, 'Detective Jake Peralta');
    await user.keyboard('{Escape}');
    await user.click(
      within(remountedMain).getByRole('button', { name: /submit character guess/i }),
    );

    // Complete Case Dossier unseals with "Halloween Heist Champion" & unmasks all speakers!
    expect(
      await within(remountedMain).findByRole('heading', { name: /halloween heist champion/i }),
    ).toBeInTheDocument();
    expectSupport(true);
    expect(within(remountedMain).getByText('Holt')).toBeInTheDocument();
    expect(within(remountedMain).getByText('Philip Davidson')).toBeInTheDocument();
    expect(within(remountedMain).getByText(/Claire Scanlon/)).toBeInTheDocument();
    expect(within(remountedMain).getByText(/Luke Del Tredici/)).toBeInTheDocument();
    expect(within(remountedMain).getByText(/Bonus Solved: Spoken by Jake/)).toBeInTheDocument();

    // Share Case Report copies spoiler-free summary to clipboard
    await user.click(
      within(remountedMain).getByRole('button', { name: /share case report/i }),
    );
    expect(writeTextSpy).toHaveBeenCalledTimes(1);
    const sharedText = String((writeTextSpy.mock.calls[0] as unknown[] | undefined)?.[0] ?? '');
    expect(sharedText).toContain('Title of Your Guess Tape #001 (Jan 1, 2026) — 2/3 tries');
    expect(sharedText).toContain('Try 1: 📼3/6 🟩🟥');
    expect(sharedText).toContain('Try 2: 📼3/6 🟩🟩');
    expect(sharedText).toContain('Bonus (Who said it): 🗣️🟩');

    // Open Stats modal from Header and verify Episode Streak = 1 & Character Streak = 1
    await user.click(screen.getByRole('button', { name: /^stats$/i }));
    expect(
      screen.getByRole('heading', { level: 1, name: /detective service stats/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('100%')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Filing Cabinet' }));
    expect(screen.getByText('Solved')).toBeInTheDocument();
  });

  it('shows Internal Affairs Incident File dossier after exhausting 3 episode tries and completing bonus round', async () => {
    const user = userEvent.setup();
    const loaderOptions = {
      baseUrl: '/',
      fetcher: createMockFetcher(),
      episodes: MOCK_EPISODES,
    };

    render(<App now={() => new Date('2026-01-02T12:00Z')} loaderOptions={loaderOptions} />);
    await screen.findByText(/sea bass is cold/i);
    await user.click(screen.getByRole('button', { name: 'Previous Case' }));
    const main = screen.getByRole('main');
    expect(await within(main).findByText(/I am about to monologue, son/i)).toBeInTheDocument();

    // Exhaust 3 wrong episode guesses: S01E01, S05E10, S06E01
    await user.selectOptions(within(main).getByLabelText(/^season$/i), '1');
    await user.selectOptions(within(main).getByLabelText(/^episode$/i), '1');
    await user.click(within(main).getByRole('button', { name: /submit case guess/i }));

    await user.selectOptions(within(main).getByLabelText(/^season$/i), '5');
    await user.selectOptions(within(main).getByLabelText(/^episode$/i), '10');
    await user.click(within(main).getByRole('button', { name: /submit case guess/i }));

    await user.selectOptions(within(main).getByLabelText(/^season$/i), '6');
    await user.selectOptions(within(main).getByLabelText(/^episode$/i), '1');
    await user.click(within(main).getByRole('button', { name: /submit case guess/i }));

    // Enters bonus round even on episode loss
    const combobox = await within(main).findByRole('combobox', {
      name: /character name or alias/i,
    });
    await user.type(combobox, 'Captain Holt');
    await user.keyboard('{Escape}');
    await user.click(within(main).getByRole('button', { name: /submit character guess/i }));

    expect(
      await within(main).findByRole('heading', { name: /internal affairs incident file/i }),
    ).toBeInTheDocument();
    expectSupport(true);
    expect(within(main).getByText(/Bonus Missed: Guessed Holt/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Filing Cabinet' }));
    expect(screen.getByText('Missed')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Case #002/ }));
    await screen.findByText(/sea bass is cold/i);
    expectSupport(false);
    await user.click(screen.getByRole('button', { name: 'Filing Cabinet' }));
    await user.click(screen.getByRole('button', { name: /Case #001/ }));
    await screen.findByRole('heading', { name: 'Precinct Breakroom' });
    expectSupport(true);
  });

  it('auto-advances across UTC midnight rollover when untouched', async () => {
    let clock = new Date('2026-01-01T23:59:00.000Z');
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

    clock = new Date('2026-01-02T00:01:00.000Z');
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    await waitFor(() => {
      expect(screen.getByText('Case #002')).toBeInTheDocument();
    });
    expect(await screen.findByText(/This sea bass is cold/i)).toBeInTheDocument();
  });
  it('bounds the cabinet, resumes progress and keeps untouched archives open at midnight', async () => {
    const user = userEvent.setup();
    let clock = new Date('2026-01-03T23:59Z');
    const loaderOptions = { fetcher: createMockFetcher(), episodes: MOCK_EPISODES };
    render(<App loaderOptions={loaderOptions} now={() => clock} />);
    const button = (name: string | RegExp) => screen.getByRole('button', { name });
    await screen.findByText(/about to monologue/i);
    expect(button('Next Case')).toBeDisabled();
    expect(button('Jump to Today')).toBeDisabled();
    await user.click(button('Previous Case'));
    await screen.findByText(/sea bass is cold/i);
    await user.click(button(/add next line/i));
    await user.click(button('Archive'));
    const rows = within(screen.getByRole('dialog')).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent(/#003.*Jan 3, 2026.*Unsolved/);
    expect(rows[1]).toHaveTextContent(/#002.*In Progress/);
    await user.click(button(/Case #001/));
    await screen.findByText(/about to monologue/i);
    expect(button('Previous Case')).toBeDisabled();
    expect(screen.getByText(/Viewing Archived Case/)).toBeInTheDocument();
    clock = new Date('2026-01-04T00:01Z');
    act(() => { window.dispatchEvent(new Event('focus')); });
    expect(button('Previous Case')).toBeDisabled();
    await user.click(button('Next Case'));
    await screen.findByText(/sea bass is cold/i);
    expect(screen.getByText(/Honeymoon context line 6/)).toBeInTheDocument();
    await user.click(button('Jump to Today'));
    expect(await screen.findByText('Case #004')).toBeInTheDocument();
    expect(button('Next Case')).toBeDisabled();
  });
  it('preserves progress on a malformed schedule and prunes stale unopened dates on retry', async () => {
    const user = userEvent.setup();
    const key = '2026-01-02';
    const store = readPersistedStore(null);
    const packedPuzzle = packPuzzlePointer(5, 14, 5);
    store.history[key] = {
      dateKey: key, packedPuzzle, episodeWon: true, attemptsUsed: 1, bonusOutcome: 'won',
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    const fetcher = createMockFetcher();
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify([packedPuzzle, -1])));
    render(<App initialDateKey="2026-01-03" loaderOptions={{ fetcher, episodes: MOCK_EPISODES }} />);
    const retry = await screen.findByRole('button', { name: /retry case retrieval/i });
    expect(readPersistedStore().history[key]).toEqual(store.history[key]);
    await user.click(retry);
    await screen.findByText(/about to monologue/i);
    expect(readPersistedStore().history[key]).toBeUndefined();
  });

});
