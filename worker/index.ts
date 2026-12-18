import { decode, encode, encrypt, recipient, signer, utf, type Keys, type Config } from './crypto';
interface Metadata {
  zone: string;
}
interface KV {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    opts?: { metadata?: Metadata; expirationTtl?: number },
  ): Promise<void>;
  delete(key: string): Promise<void>;
  list(opts: { prefix: string; limit: number; cursor?: string }): Promise<{
    keys: { name: string; metadata?: Metadata }[];
    list_complete: boolean;
    cursor?: string;
  }>;
}
interface Env extends Config {
  ASSETS: { fetch(r: Request): Promise<Response> };
  PUSH_SUBSCRIPTIONS?: KV;
}
interface RecordData {
  endpoint: string;
  keys: Keys;
  zone: string;
  version: 1;
  applicationKey: string;
}
const hosts = new Set([
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
]);
export function trusted(value: string) {
  const url = new URL(value);
  if (
    typeof value !== 'string' ||
    url.port ||
    url.username ||
    url.password ||
    !hosts.has(url.hostname) ||
    url.protocol !== 'https:' ||
    value !== url.href ||
    !value.startsWith(url.origin + '/') ||
    url.pathname === '/' ||
    value.includes('#') ||
    /%(?![\da-f]{2})/i.test(value)
  )
    throw Error();
  return url;
}
export function local(now: number, zone: string) {
  if (
    typeof zone !== 'string' ||
    !/^([A-Za-z_]+\/)*[A-Za-z0-9_+-]+$/.test(zone) ||
    /^[+-]/.test(zone)
  )
    throw Error();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  });
  const { year, month, day, hour, minute } = Object.fromEntries(
    fmt.formatToParts(now).map((p) => [p.type, p.value]),
  );
  return { date: [year, month, day].join('-'), due: hour === '09' && Number(minute) < 30 };
}
async function validate(r: RecordData) {
  trusted(r.endpoint);
  local(Date.now(), r.zone);
  decode(r.keys.auth, 16);
  await recipient(r.keys.p256dh);
  return 'sub:' + encode(new Uint8Array(await crypto.subtle.digest('SHA-256', utf(r.endpoint))));
}
const reply = (status: number, data: object = {}) =>
  Response.json(status >= 400 ? { error: status } : data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
async function read(r: Request) {
  const reader = r.body?.getReader();
  if (!reader) throw Error();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0,
    body = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 4096) {
      void reader.cancel();
      throw Error('size');
    }
    body += decoder.decode(value, { stream: true });
  }
  return JSON.parse(body + decoder.decode());
}
async function api(request: Request, env: Env, url: URL) {
  const kv = env.PUSH_SUBSCRIPTIONS;
  const config = url.pathname === '/api/push/config';
  if (!config && url.pathname !== '/api/push/subscribe') return reply(404);
  const method = request.method;
  if (config ? method !== 'GET' : !['POST', 'DELETE'].includes(method)) return reply(405);
  if (!config && request.headers.get('origin') !== url.origin) return reply(403);
  if (!kv) return reply(503);
  if (config || method === 'POST') {
    try {
      await signer(env);
    } catch {
      return reply(503);
    }
  }
  if (config) return reply(200, { key: env.VAPID_PUBLIC_KEY });
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? ''))
    return reply(415);
  let record: RecordData, id: string;
  try {
    const input = await read(request);
    if (
      Object.keys(input).sort().join() !== 'endpoint,keys,zone' ||
      Object.keys(input.keys).sort().join() !== 'auth,p256dh'
    )
      return reply(400);
    const {
      endpoint,
      keys: { auth, p256dh },
      zone,
    } = input;
    record = {
      version: 1,
      endpoint,
      keys: { auth, p256dh },
      zone,
      applicationKey: env.VAPID_PUBLIC_KEY ?? '',
    };
    id = await validate(record);
  } catch (e) {
    return reply(e instanceof Error && e.message === 'size' ? 413 : 400);
  }
  const previous = await kv.get(id);
  if (previous) {
    const old = JSON.parse(previous);
    if (
      old.version !== 1 ||
      old.keys.auth !== record.keys.auth ||
      old.keys.p256dh !== record.keys.p256dh
    )
      return reply(403);
  }
  if (method === 'DELETE') {
    if (previous) await kv.delete(id);
  } else if (previous !== JSON.stringify(record))
    await kv.put(id, JSON.stringify(record), { metadata: { zone: record.zone } });
  return reply(200, { active: method === 'POST' });
}
export async function deliver(r: RecordData, authorize: Awaited<ReturnType<typeof signer>>) {
  const url = trusted(r.endpoint);
  const headers = {
    Authorization: await authorize(url.origin),
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: '900',
    Topic: 'morning-case',
    Urgency: 'normal',
  };
  const body = await encrypt(r.keys, 'Morning briefing');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      body,
      headers,
      redirect: 'manual',
      signal: controller.signal,
    });
    void response.body?.cancel().catch(() => {});
    return response;
  } finally {
    clearTimeout(timer);
  }
}
export async function sweep(env: Env) {
  const storage = env.PUSH_SUBSCRIPTIONS;
  if (!storage) return;
  const kv = storage;
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) return;
  const sign = await signer(env);
  const tokens = new Map<string, Promise<string>>();
  function authorize(origin: string) {
    if (!tokens.has(origin)) tokens.set(origin, sign(origin));
    return tokens.get(origin)!;
  }
  const counts: Record<string, number> = {};
  const count = (key: string) => (counts[key] = (counts[key] ?? 0) + 1);
  const zones = new Map<string, boolean>();
  let remaining = 40;
  async function processOne(name: string) {
    const raw = await kv.get(name);
    if (!raw) return;
    const r: RecordData = JSON.parse(raw);
    if (
      r.version !== 1 ||
      r.applicationKey !== env.VAPID_PUBLIC_KEY ||
      (await validate(r)) !== name
    )
      return;
    const { date, due } = local(Date.now(), r.zone);
    if (!due) return;
    const receipt = 'sent:' + name;
    const state = JSON.parse((await kv.get(receipt)) ?? '{}');
    if (state.date === date || state.after > Date.now() || !local(Date.now(), r.zone).due) return;
    // Keep delivery receipts separate so an in-flight send can't restore a deleted subscription.
    const response = await deliver(r, authorize);
    const status = response.status;
    count(String(status));
    if (status === 404 || status === 410) {
      if ((await kv.get(name)) === raw) await kv.delete(name);
      return;
    }
    const retry = response.headers.get('Retry-After');
    const after =
      retry && /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry ?? '');
    const transient = status === 429 || status >= 500;
    const retryAt = transient && Number.isFinite(after) ? Math.max(after, Date.now() + 60000) : 0;
    await kv.put(receipt, JSON.stringify({ date: transient ? null : date, after: retryAt }), {
      expirationTtl: Math.max(172800, Math.ceil((retryAt - Date.now()) / 1000)),
    });
  }
  let cursor: string | undefined;
  for (let page = 0; page < 6 && remaining; page++) {
    const result = await kv.list({ prefix: 'sub:', limit: 500, ...(cursor ? { cursor } : {}) });
    const batch: string[] = [];
    for (const { name, metadata } of result.keys) {
      try {
        if (!metadata) continue;
        const zone = metadata.zone;
        if (!zones.has(zone)) zones.set(zone, local(Date.now(), zone).due);
        if (zones.get(zone)) batch.push(name);
      } catch {
        count('invalid');
      }
    }
    while (batch.length && remaining) {
      await Promise.all(
        batch.splice(0, Math.min(3, remaining)).map(async (name) => {
          remaining--;
          try {
            await processOne(name);
          } catch {
            count('failed');
          }
        }),
      );
    }
    if (result.list_complete || !result.cursor) break;
    cursor = result.cursor;
  }
  console.log('Briefing totals', counts);
}
export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await api(request, env, url);
    } catch {
      return reply(503);
    }
  },
  async scheduled(_event: unknown, env: Env) {
    try {
      await sweep(env);
    } catch {
      console.warn('Briefing unavailable');
    }
  },
};
