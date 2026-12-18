// @vitest-environment node
import { createECDH, createDecipheriv, hkdfSync } from 'node:crypto';
import app, { local, sweep, trusted } from '../worker';
import { encode, decode, derive, encrypt, signer, utf } from '../worker/crypto';
const origin = 'https://example.test';
const endpoint = 'https://fcm.googleapis.com/fcm/send/synthetic?ticket=a%2Fb';
const user = createECDH('prime256v1');
const keys = {
  p256dh: encode(user.generateKeys()),
  auth: encode(crypto.getRandomValues(new Uint8Array(16))),
};
const payload = { endpoint, keys, zone: 'UTC' };
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
  'verify',
]);
const config = {
  VAPID_PUBLIC_KEY: encode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
  VAPID_PRIVATE_KEY: encode(
    new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey)),
  ),
  VAPID_SUBJECT: 'mailto:test@example.com',
};
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it.each([
  'http://fcm.googleapis.com',
  '//fcm.googleapis.com',
  'https://fcm.googleapis.com.evil.test',
  'https://fake.push.apple.com',
  'https://x:y@fcm.googleapis.com',
  'https://fcm.googleapis.com:444',
  'https://localhost',
  'https://127.0.0.1',
  'https://10.0.0.1',
  'https://169.254.169.254',
  'https://[::1]',
  'https://%66cm.googleapis.com',
  'https://fcm.googleapis.com/..',
  'bad',
])('rejects %s', (s) => expect(() => trusted(s + '/a')).toThrow());
it.each([
  endpoint,
  'https://web.push.apple.com/Q',
  'https://updates.push.services.mozilla.com/wpush/v2/abc',
])('preserves %s', (s) => expect(trusted(s).href).toBe(s));
it('matches RFC 8291 Appendix A CEK', async () => {
  expect(
    encode(
      await derive(
        decode('S4lYMb_L0FxCeq0WhDx813KgSYqU26kOyzWUdsXYyrg'),
        decode('DGv6ra1nlYgDCS1FRnbzlw'),
        utf('Content-Encoding: aes128gcm\0'),
        16,
      ),
    ),
  ).toBe('oIhVW04MRdy2XN9CiKLxTg');
});
it('opens one record independently and authenticates every byte', async () => {
  const b = Buffer.from(await encrypt(keys, 'Olá 📼'));
  expect(b.readUInt32BE(16)).toBe(4096);
  expect(b[20]).toBe(65);
  const sender = b.subarray(21, 86);
  expect(encode(sender)).not.toBe(config.VAPID_PUBLIC_KEY);
  function open(auth: string) {
    const ikm = Buffer.from(
      hkdfSync(
        'sha256',
        user.computeSecret(sender),
        decode(auth),
        Buffer.concat([Buffer.from('WebPush: info\0'), user.getPublicKey(), sender]),
        32,
      ),
    );
    const expand = (label: string, n: number) =>
      Buffer.from(
        hkdfSync('sha256', ikm, b.subarray(0, 16), 'Content-Encoding: ' + label + '\0', n),
      );
    const aes = createDecipheriv('aes-128-gcm', expand('aes128gcm', 16), expand('nonce', 12));
    aes.setAuthTag(b.subarray(-16));
    return Buffer.concat([aes.update(b.subarray(86, -16)), aes.final()]).toString();
  }
  expect(open(keys.auth)).toBe('Olá 📼\x02');
  expect(() => open(encode(new Uint8Array(16)))).toThrow();
  b[86] = b[86]! ^ 1;
  expect(() => open(keys.auth)).toThrow();
  await expect(encrypt(keys, 'a'.repeat(3994))).rejects.toThrow();
});
it('verifies ES256 and claims', async () => {
  const header = await (await signer(config))(origin);
  expect(header).toMatch(/^vapid t=.*?, k=/);
  expect(header.endsWith(config.VAPID_PUBLIC_KEY)).toBe(true);
  const [h, p, s] = header.slice(8).split(',')[0]!.split('.');
  expect(JSON.parse(atob(h!)).alg).toBe('ES256');
  const claims = JSON.parse(Buffer.from(p!, 'base64url').toString());
  expect(claims).toMatchObject({ aud: origin, sub: config.VAPID_SUBJECT });
  expect(claims.exp - Math.floor(Date.now() / 1000)).toBeGreaterThan(3500);
  expect(
    await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.publicKey,
      decode(s!),
      utf(h + '.' + p),
    ),
  ).toBe(true);
  await expect(signer({ ...config, VAPID_PRIVATE_KEY: 'bad' })).rejects.toThrow();
});
it.each([
  ['UTC', '2024-02-29T09:00'],
  ['America/Sao_Paulo', '2026-01-01T12:00'],
  ['America/New_York', '2026-03-08T13:00'],
  ['America/Los_Angeles', '2026-11-01T17:00'],
  ['Europe/London', '2026-03-29T08:00'],
  ['Europe/Berlin', '2026-10-25T08:00'],
  ['Asia/Kolkata', '2026-01-01T03:30'],
  ['Asia/Kathmandu', '2026-01-01T03:15'],
  ['Australia/Adelaide', '2026-06-01T23:30'],
  ['Australia/Lord_Howe', '2026-04-04T22:30'],
  ['Australia/Lord_Howe', '2026-10-03T22:00'],
  ['Pacific/Chatham', '2026-01-01T19:15'],
  ['Pacific/Kiritimati', '2025-12-31T19:00'],
  ['Etc/GMT+12', '2026-01-01T21:00'],
])('uses wall time in %s at %s', (zone, time) => {
  const now = Date.parse(time + 'Z');
  expect([-1, 0, 29, 30, 120].map((m) => local(now + m * 60000, zone!).due)).toEqual([
    false,
    true,
    true,
    false,
    false,
  ]);
  if (zone === 'Pacific/Kiritimati') expect(local(now, zone).date).toBe('2026-01-01');
});
function fixture() {
  const db = new Map<string, string>();
  const kv = {
    get: vi.fn(async (k: string) => db.get(k) ?? null),
    put: vi.fn(async (k: string, v: string) => {
      db.set(k, v);
    }),
    delete: vi.fn(async (k: string) => {
      db.delete(k);
    }),
    list: vi.fn(async ({ cursor }: { cursor?: string }) =>
      cursor
        ? {
            keys: [...db.keys()]
              .filter((k) => k.startsWith('sub:'))
              .map((name) => ({ name, metadata: { zone: 'UTC' } })),
            list_complete: true,
          }
        : { keys: [], cursor: 'next', list_complete: false },
    ),
  };
  const env = {
    ...config,
    PUSH_SUBSCRIPTIONS: kv,
    ASSETS: { fetch: async () => new Response('shell') },
  };
  const request = (method = 'POST', body = JSON.stringify(payload), source = origin) =>
    app.fetch(
      new Request(origin + '/api/push/subscribe', {
        method,
        headers: { origin: source, 'content-type': 'application/json' },
        body,
      }),
      env,
    );
  return { request, db, kv, env };
}
it('routes assets, fails closed and authenticates mutations', async () => {
  const { request, kv, env } = fixture();
  expect(await (await app.fetch(new Request(origin), env)).text()).toBe('shell');
  const get = new Request(origin + '/api/push/config');
  expect((await app.fetch(get, { ASSETS: env.ASSETS })).status).toBe(503);
  expect(await (await app.fetch(get, env)).json()).toEqual({ key: config.VAPID_PUBLIC_KEY });
  expect((await request('POST', '{}', 'null')).status).toBe(403);
  expect((await request('POST', 'x'.repeat(4097))).status).toBe(413);
  for (const body of [
    '{',
    '{}',
    ...[
      { zone: 'Invalid' },
      { keys: { ...keys, auth: '=' } },
      { keys: { ...keys, auth: 'AA' } },
      { keys: { ...keys, p256dh: encode(new Uint8Array(65).fill(4)) } },
    ].map((x) => JSON.stringify({ ...payload, ...x })),
  ])
    expect((await request('POST', body)).status).toBe(400);
  await request();
  await request();
  expect(kv.put).toHaveBeenCalledTimes(1);
  await request('POST', JSON.stringify({ ...payload, zone: 'Europe/London' }));
  expect(kv.put).toHaveBeenCalledTimes(2);
  for (const method of ['POST', 'DELETE'])
    expect(
      (
        await request(
          method,
          JSON.stringify({ ...payload, keys: { ...keys, auth: encode(new Uint8Array(16)) } }),
        )
      ).status,
    ).toBe(403);
  expect((await request('DELETE')).status).toBe(200);
  kv.get.mockRejectedValueOnce(Error());
  expect((await request()).status).toBe(503);
});
it.each([201, 302, 400, 401, 403, 404, 410, 413, 429, 503, 0])(
  'isolates failures and respects status %i',
  async (status) => {
    vi.useFakeTimers().setSystemTime(new Date('2026-01-01T09:00Z'));
    const { request, db, kv, env } = fixture();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const send = vi.fn(async () => {
      if (!status) throw Error();
      return new Response(null, { status, headers: { 'Retry-After': '1800' } });
    });
    vi.stubGlobal('fetch', send);
    db.set('sub:corrupt', '{');
    await request();
    await sweep(env);
    vi.advanceTimersByTime(900000);
    await sweep(env);
    expect(send).toHaveBeenCalledTimes(status ? 1 : 2);
    expect(send).toHaveBeenCalledWith(
      new URL(endpoint),
      expect.objectContaining({ redirect: 'manual', signal: expect.any(AbortSignal) }),
    );
    expect(kv.delete).toHaveBeenCalledTimes([404, 410].includes(status) ? 1 : 0);
    expect(JSON.stringify(log.mock.calls)).not.toContain(endpoint);
  },
);
it('limits in-flight provider calls and isolates timeouts', async () => {
  vi.useFakeTimers().setSystemTime(new Date('2026-01-01T09:00Z'));
  const { request, env } = fixture();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  for (let i = 0; i < 7; i++)
    await request('POST', JSON.stringify({ ...payload, endpoint: endpoint + i }));
  let active = 0,
    peak = 0;
  const send = vi.fn(async (_url: URL, init: RequestInit) => {
    peak = Math.max(peak, ++active);
    if (peak < 3)
      await new Promise<void>((resolve) => init.signal?.addEventListener('abort', () => resolve()));
    else vi.advanceTimersByTime(8001);
    active--;
    return new Response(null, { status: 201 });
  });
  vi.stubGlobal('fetch', send);
  await sweep(env);
  expect(peak).toBe(3);
  expect(send).toHaveBeenCalledTimes(7);
});
