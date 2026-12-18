const subtle = crypto.subtle;
export const utf = (s: string) => new TextEncoder().encode(s);
export const encode = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
export function decode(s: string, n?: number) {
  if (typeof s !== 'string' || !/^[-_a-zA-Z0-9]+$/.test(s)) throw Error();
  const bytes = Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  );
  if (encode(bytes) !== s || (n && bytes.length !== n)) throw Error();
  return bytes;
}
const exchange = { name: 'ECDH', namedCurve: 'P-256' };
const signing = { name: 'ECDSA', namedCurve: 'P-256' };
const algorithm = { name: 'ECDSA', hash: 'SHA-256' };
export function recipient(value: string) {
  const raw = decode(value, 65);
  if (raw[0] !== 4) throw Error();
  return subtle.importKey('raw', raw, exchange, false, []);
}
export async function derive(
  input: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  length: number,
) {
  const key = await subtle.importKey('raw', input, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(
    await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8),
  );
}
export interface Keys {
  p256dh: string;
  auth: string;
}
export async function encrypt(keys: Keys, message: string) {
  const data = utf(message);
  if (data.length > 3993) throw Error();
  const remote = await recipient(keys.p256dh);
  const pair = await subtle.generateKey(exchange, true, ['deriveBits']);
  const local = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const shared = new Uint8Array(
    await subtle.deriveBits({ name: 'ECDH', public: remote }, pair.privateKey, 256),
  );
  const info = new Uint8Array([...utf('WebPush: info\0'), ...decode(keys.p256dh), ...local]);
  const ikm = await derive(shared, decode(keys.auth, 16), info, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const material = await derive(ikm, salt, utf('Content-Encoding: aes128gcm\0'), 16);
  const iv = await derive(ikm, salt, utf('Content-Encoding: nonce\0'), 12);
  const key = await subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt']);
  const sealed = await subtle.encrypt({ name: 'AES-GCM', iv }, key, new Uint8Array([...data, 2]));
  return new Uint8Array([...salt, 0, 0, 16, 0, 65, ...local, ...new Uint8Array(sealed)]);
}
export interface Config {
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}
export async function signer(env: Config) {
  const { VAPID_PUBLIC_KEY: k, VAPID_PRIVATE_KEY: d, VAPID_SUBJECT: sub } = env;
  if (
    !k ||
    !d ||
    !sub ||
    !(/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sub) || new URL(sub).protocol === 'https:')
  )
    throw Error();
  const pub = await subtle.importKey('raw', decode(k, 65), signing, false, ['verify']);
  const key = await subtle.importKey('pkcs8', decode(d), signing, false, ['sign']);
  const proof = await subtle.sign(algorithm, key, utf(k));
  if (!(await subtle.verify(algorithm, pub, proof, utf(k)))) throw Error();
  return async (aud: string) => {
    const part = (obj: object) => encode(utf(JSON.stringify(obj)));
    const token =
      part({ typ: 'JWT', alg: 'ES256' }) +
      '.' +
      part({ aud, sub, exp: Math.floor(Date.now() / 1000) + 3600 });
    const sig = await subtle.sign(algorithm, key, utf(token));
    return 'vapid t=' + token + '.' + encode(new Uint8Array(sig)) + ', k=' + k;
  };
}
