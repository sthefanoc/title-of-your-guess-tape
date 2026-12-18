import { readFileSync } from 'node:fs';
import { DEFAULT_APP_URL } from './lib/share';

const built = process.env.CHECK_DIST === '1';
const html = readFileSync(built ? 'dist/index.html' : 'index.html', 'utf8');
const page = new DOMParser().parseFromString(html, 'text/html');

it('publishes one static, spoiler-free preview without external scripts', () => {
  const origin = 'https://title-of-your-guess-tape.sthefano-ecd.workers.dev/';
  const title = 'Title of Your Guess Tape | Daily Brooklyn Nine-Nine Game';
  const meta = (key: string) => {
    const attr = key.startsWith('og:') ? 'property' : 'name';
    const tags = page.querySelectorAll<HTMLMetaElement>(`meta[${attr}="${key}"]`);
    expect(tags).toHaveLength(1);
    return tags[0]!.content;
  };

  expect(origin).toBe(DEFAULT_APP_URL + '/');
  expect(new URL(origin).protocol).toBe('https:');
  expect(page.title).toBe(title);
  expect(page.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(origin);
  expect(meta('theme-color')).toBe('#12233d');
  expect(meta('description')).toContain('Brooklyn Nine-Nine');
  expect(meta('og:type')).toBe('website');
  expect(meta('og:site_name')).toBe('Title of Your Guess Tape');
  expect(meta('og:url')).toBe(origin);
  expect(meta('og:image:type')).toBe('image/png');
  expect(meta('og:image:width')).toBe('1200');
  expect(meta('og:image:height')).toBe('630');
  expect(meta('og:image:alt')).toContain('cassette');
  expect(meta('twitter:card')).toBe('summary_large_image');
  for (const prefix of ['og', 'twitter']) {
    expect(meta(`${prefix}:title`)).toBe(title);
    expect(meta(`${prefix}:description`)).toBe(meta('description'));
    expect(meta(`${prefix}:image`)).toBe(origin + 'case-file.png');
    expect(meta(`${prefix}:image:alt`)).toBe(meta('og:image:alt'));
  }
  expect(page.querySelectorAll('script')).toHaveLength(1);
  expect(page.querySelector('script')?.getAttribute('src')).toMatch(/^\/(src|assets)\//);
  expect(html).not.toMatch(/ko-fi|<iframe/i);
});

it('ships a vector icon and a 1200 by 630 PNG', () => {
  const dir = built ? 'dist' : 'public';
  expect(page.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe('/favicon.svg');
  expect(readFileSync(`${dir}/favicon.svg`, 'utf8')).toContain('<svg');
  const png = readFileSync(`${dir}/case-file.png`);
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(630);
});

it('ships separate standard and maskable icons, touch art and a badge', () => {
  const dir = built ? 'dist' : 'public';
  expect(page.querySelector('link[rel="manifest"]')?.getAttribute('href')).toBe(
    '/manifest.webmanifest',
  );
  expect(page.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href')).toBe(
    '/apple.png',
  );
  const manifest = JSON.parse(readFileSync(dir + '/manifest.webmanifest', 'utf8'));
  expect(manifest).toMatchObject({
    start_url: '/',
    scope: '/',
    id: '/',
    display: 'standalone',
    lang: 'en',
  });
  const files: Record<string, number> = { '/apple.png': 180, '/badge.png': 96 };
  for (const size of [192, 512])
    for (const purpose of ['any', 'maskable']) {
      const src = '/' + (purpose === 'any' ? 'icon' : 'mask') + size + '.png';
      expect(manifest.icons).toContainEqual({
        src,
        purpose,
        sizes: size + 'x' + size,
        type: 'image/png',
      });
      files[src] = size;
    }
  for (const [path, n] of Object.entries(files)) {
    const b = readFileSync(dir + path);
    expect(b.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect([b.readUInt32BE(16), b.readUInt32BE(20)]).toEqual([n, n]);
  }
});
if (built)
  it('pins every shell asset and excludes private configuration', () => {
    const sw = readFileSync('dist/sw.js', 'utf8');
    const { shell, hashes } = JSON.parse(sw.split('=')[1]!.split(', version')[0]!);
    expect(shell).toContain('/');
    expect(shell.join(' ')).not.toContain('season-');
    for (const path of Object.keys(hashes)) {
      const content = readFileSync('dist' + (path === '/' ? '/index.html' : path));
      expect(content.length).toBeGreaterThan(0);
      if (path.endsWith('.js')) {
        expect(html).toContain(path);
        expect(content.toString()).not.toMatch(
          /VAPID_PRIVATE_KEY|pkcs8|PUSH_SUBSCRIPTIONS|kyrL1jIIO/,
        );
      }
    }
  });

it('keeps maskable art in the inner circle and reserves alpha for the badge', async () => {
  const { inflateSync } = await import('node:zlib');
  for (const name of ['mask192', 'mask512', 'icon192', 'icon512', 'apple', 'badge']) {
    const png = readFileSync((built ? 'dist/' : 'public/') + name + '.png');
    const n = png.readUInt32BE(16);
    const pixels = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
    let transparent = 0,
      opaque = 0,
      maxRadius = 0;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const index = y * (1 + 4 * n) + 1 + x * 4;
        if (pixels[index + 3] === 0) transparent++;
        if (pixels[index + 3] === 255) opaque++;
        if (pixels.readUInt32BE(index) !== 0x12233dff)
          maxRadius = Math.max(maxRadius, Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2));
      }
    if (name.startsWith('mask')) expect(maxRadius).toBeLessThan(0.4 * n);
    if (name === 'badge') {
      expect(transparent).toBeGreaterThan(0);
      expect(opaque).toBeGreaterThan(0);
    } else expect(opaque).toBe(n * n);
  }
});
