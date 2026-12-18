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
