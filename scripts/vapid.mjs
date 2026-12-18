import { writeFileSync } from 'node:fs';
const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
  'verify',
]);
const encode = async (format, key) =>
  Buffer.from(await crypto.subtle.exportKey(format, key)).toString('base64url');
writeFileSync(
  '.dev.vars',
  `VAPID_PUBLIC_KEY=${await encode('raw', keys.publicKey)}
VAPID_PRIVATE_KEY=${await encode('pkcs8', keys.privateKey)}
VAPID_SUBJECT=mailto:replace@example.com
`,
  { flag: 'wx', mode: 0o600 },
);
