import { resolveTipJarUrl } from './tipJar';

describe('Ko-fi creator URL', () => {
  it.each(['detective99', 'Case_File-9', 'squad/'])('accepts %s', (handle) => {
    expect(resolveTipJarUrl(`https://ko-fi.com/${handle}`)).toBe(
      `https://ko-fi.com/${handle.replace(/\/$/, '')}`,
    );
  });

  it.each([
    undefined, '', '  ', 'bad url', 'https://[', 'javascript:alert(1)', 'data:text/html,hi',
    'http://ko-fi.com/a', '//ko-fi.com/a', 'https://example.org/a',
    'https://ko-fi.com.example.org/a', 'https://www.ko-fi.com/a',
    'https://ko-fi.com@evil.test/a', 'https://user:pass@ko-fi.com/a',
    'https://@ko-fi.com/a', 'https://ko-fi.com:8443/a', 'https://ko-fi.com:443/a',
    ...['', '-', 'a.b', 'a b', 'a?', 'a#', 'a?next=https://evil.test', 'a#redirect',
      'a/b', 'a//', 'a%2Fb', 'a%5cb', 'a/../b', '%2e%2e/b', 'a/./', 'a\nb',
      'redirect/https://evil.test', '%252e%252e', 'a\\b',
    ].map((path) => `https://ko-fi.com/${path}`),
  ])('falls back for %j', (value) => {
    expect(resolveTipJarUrl(value)).toBe('https://ko-fi.com/sthefanoc');
  });
});
