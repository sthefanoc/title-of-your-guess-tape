// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
const origin = 'https://game.test';
const season = '/data/season-1.json';
function worker() {
  const handlers: Record<string, (e: unknown) => void> = {};
  const entries = new Map<string, Response>();
  const put = vi.fn(async (k: string, v: Response) => entries.set(k, v));
  const caches = {
    keys: async () => ['other', 'guess-tape-shell-old'],
    delete: vi.fn(async () => true),
    open: async () => ({ match: async (k: string) => entries.get(k)?.clone(), put }),
  };
  const fetch = vi.fn(async () => new Response('ok'));
  const shell = ['/', '/assets/game-abc.js', '/data/puzzles.json'];
  const hashes = Object.fromEntries(
    [...shell, season].map((k) => [k, createHash('sha256').update('ok').digest('hex')]),
  );
  const focus = vi.fn(),
    openWindow = vi.fn(),
    showNotification = vi.fn();
  const self = {
    addEventListener: (k: string, f: (e: unknown) => void) => (handlers[k] = f),
    clients: { claim: vi.fn(), matchAll: async () => [{ url: origin + '/', focus }], openWindow },
    registration: { showNotification },
  };
  runInNewContext(readFileSync('scripts/sw.js', 'utf8'), {
    shell,
    version: 'new',
    hashes,
    self,
    caches,
    location: { origin },
    fetch,
    crypto,
    URL,
  });
  function event(name: string, path = '/', method = 'GET') {
    let result: Promise<Response> | undefined;
    function save(value: Promise<Response>) {
      result = value;
    }
    handlers[name]!({
      request: new Request(new URL(path, origin), { method }),
      respondWith: save,
      waitUntil: save,
      notification: { close: vi.fn() },
    });
    return result;
  }
  return { event, fetch, caches, entries, put, focus, openWindow, showNotification };
}
it('waits for activation, isolates caches and reuses downloaded seasons', async () => {
  const { event, fetch, caches, entries } = worker();
  await event('install');
  expect(entries.size).toBe(3);
  expect(entries.has(season)).toBe(false);
  await event('activate');
  expect(caches.delete.mock.calls).toEqual([['guess-tape-shell-old']]);
  await event('fetch', season);
  fetch.mockRejectedValue(Error());
  for (const path of ['/', season]) expect(await (await event('fetch', path))?.text()).toBe('ok');
  for (const path of ['/api/push/config', 'https://ko-fi.com/', '/?x', 'https://evil.test/'])
    expect(event('fetch', path)).toBeUndefined();
  expect(event('fetch', '/', 'POST')).toBeUndefined();
});
it('rejects offline misses and stale bytes, then recovers despite quota pressure', async () => {
  const { event, fetch, put, entries } = worker();
  fetch
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce(new Response('<html>'))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  for (let i = 0; i < 2; i++) await expect(event('fetch', season)).rejects.toThrow();
  expect((await event('fetch', season))?.status).toBe(503);
  put.mockRejectedValueOnce(Error());
  expect(await (await event('fetch', season))?.text()).toBe('ok');
  expect(entries.size).toBe(0);
});
it('uses fixed copy and focuses the existing game', async () => {
  const { event, focus, openWindow, showNotification } = worker();
  await event('push');
  await event('notificationclick');
  expect(showNotification).toHaveBeenCalledOnce();
  expect(focus).toHaveBeenCalledOnce();
  expect(openWindow).not.toHaveBeenCalled();
});
