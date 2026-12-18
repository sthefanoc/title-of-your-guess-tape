import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Preferences, appleMobile } from './components/Preferences';
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});
it.each(['accepted', 'dismissed'])('consumes a deferred prompt once (%s)', async (outcome) => {
  render(<Preferences />);
  fireEvent.click(screen.getByRole('button', { name: 'Detective Preferences' }));
  const prompt = vi.fn(async () => ({ outcome }));
  fireEvent(window, Object.assign(new Event('beforeinstallprompt'), { prompt }));
  expect(prompt).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Install game'));
  await screen.findByText(/Installation accepted|Install later/);
  expect(screen.queryByText('Install game')).toBeNull();
  fireEvent(window, new Event('appinstalled'));
  expect(screen.getByText(/Installed on/)).toBeVisible();
});
it.each(['iPhone', 'iPad', 'Macintosh'])('recognizes %s touch', (ua) =>
  expect(appleMobile(ua, 5)).toBe(true),
);
it('respects standalone mode', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  render(<Preferences />);
  fireEvent.click(screen.getByRole('button', { name: 'Detective Preferences' }));
  expect(screen.getByText(/Installed on/)).toBeVisible();
});
function setup(permission: string, backend = true) {
  const requestPermission = vi.fn(async () => 'granted');
  vi.stubGlobal('Notification', { permission, requestPermission });
  const unsubscribe = vi.fn(async () => true);
  const subscribe = vi.fn(async () => ({ unsubscribe, toJSON: () => ({}) }));
  const showNotification = vi.fn(async () => {});
  const reg = {
    active: true,
    pushManager: { subscribe, getSubscription: async () => null },
    showNotification,
  };
  vi.stubGlobal('navigator', {
    userAgent: 'Desktop',
    serviceWorker: { getRegistration: async () => reg },
  });
  const api = vi.fn(async (path: string, init: RequestInit) =>
    Response.json(
      path.endsWith('config') ? { key: 'B' + 'a'.repeat(86) } : { active: init.method === 'POST' },
      { status: backend ? 200 : 503 },
    ),
  );
  vi.stubGlobal('fetch', api);
  render(<Preferences />);
  fireEvent.click(screen.getByRole('button', { name: 'Detective Preferences' }));
  return { requestPermission, subscribe, unsubscribe, api, showNotification };
}
it('only asks on activation and confirms both server mutations', async () => {
  const { requestPermission, subscribe, unsubscribe, api } = setup('default');
  await screen.findByText('No background subscription.');
  expect(requestPermission).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Enable background briefing'));
  await screen.findByText('Background briefing active.');
  expect(subscribe).toHaveBeenCalledOnce();
  expect(requestPermission).toHaveBeenCalledOnce();
  expect(api.mock.calls.at(-1)?.[1].body).toContain('zone');
  fireEvent.click(screen.getByText('Disable background briefing'));
  await waitFor(() => expect(unsubscribe).toHaveBeenCalledOnce());
});
it('explains denied permissions', async () => {
  const { requestPermission } = setup('denied');
  await screen.findByText(/Notifications blocked/);
  expect(requestPermission).not.toHaveBeenCalled();
  expect(screen.queryByText(/Enable only/)).toBeNull();
});
it('keeps local mode voluntary without a backend', async () => {
  const { requestPermission } = setup('granted', false);
  await screen.findByText('Background service unavailable.');
  expect(localStorage.length).toBe(0);
  fireEvent.click(screen.getByText(/Enable only/));
  await screen.findByText(/Local only/);
  expect(requestPermission).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Disable local briefing'));
  await screen.findByText('Briefing off.');
});
it.each(['expired', 'rotated', 'current', 'offline'])(
  'reconciles an existing %s subscription',
  async (state) => {
    const sub = {
      options: {
        applicationServerKey: new Uint8Array(65).fill(state === 'rotated' ? 5 : 4).buffer,
      },
      expirationTime: state === 'expired' ? 1 : null,
      toJSON: () => ({}),
    };
    const key = btoa(String.fromCharCode(...new Uint8Array(65).fill(4))).replace(/=+$/, '');
    vi.stubGlobal('navigator', {
      userAgent: 'Desktop',
      serviceWorker: {
        getRegistration: async () => ({
          active: true,
          pushManager: { getSubscription: async () => sub },
        }),
      },
    });
    vi.stubGlobal('Notification', { permission: 'granted' });
    const api = vi.fn(async () => {
      if (state === 'offline') throw Error();
      return Response.json({ key, active: true });
    });
    vi.stubGlobal('fetch', api);
    render(<Preferences />);
    fireEvent.click(screen.getByRole('button', { name: 'Detective Preferences' }));
    await screen.findByText(
      state === 'offline'
        ? /Could not confirm/
        : state === 'current'
          ? /Background briefing active/
          : /expired or key changed/,
    );
    expect(api).toHaveBeenCalledTimes(state === 'current' ? 2 : 1);
  },
);

it('checks a waking tab once per local date and stops after disable', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date(2026, 5, 2, 8, 50));
    const { showNotification } = setup('granted', false);
    await screen.findByText('Background service unavailable.');
    fireEvent.click(screen.getByText(/Enable only/));
    await screen.findByText(/Local only/);
    expect(showNotification).not.toHaveBeenCalled();
    vi.setSystemTime(new Date(2026, 5, 2, 9, 12));
    fireEvent.focus(window);
    fireEvent.focus(window);
    expect(showNotification).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText('Disable local briefing'));
    await screen.findByText('Briefing off.');
    vi.setSystemTime(new Date(2026, 5, 3, 9, 0));
    fireEvent.focus(window);
    expect(showNotification).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
