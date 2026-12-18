import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const digest = (data) => createHash('sha256').update(data).digest('hex');
const shell = [
  '/',
  ...readdirSync('dist/assets').map((x) => '/assets/' + x),
  '/manifest.webmanifest',
  '/favicon.svg',
  '/apple.png',
  '/badge.png',
  '/icon192.png',
  '/icon512.png',
  '/mask192.png',
  '/mask512.png',
  '/data/puzzles.json',
];
const hashes = Object.fromEntries(
  [...shell, ...Array.from({ length: 8 }, (_, i) => '/data/season-' + (i + 1) + '.json')].map(
    (path) => [path, digest(readFileSync('dist' + (path === '/' ? '/index.html' : path)))],
  ),
);
const body = readFileSync('scripts/sw.js', 'utf8');
const config = JSON.stringify({ shell, hashes });
writeFileSync(
  'dist/sw.js',
  `const {shell,hashes}=${config}, version='${digest(body + config)}';\n` + body,
);
