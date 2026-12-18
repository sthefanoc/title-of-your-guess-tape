const DEFAULT_TIP_JAR = 'https://ko-fi.com/sthefanoc';

export function resolveTipJarUrl(value?: string): string {
  if (!value) return DEFAULT_TIP_JAR;

  try {
    const url = new URL(value);
    // Compare the original spelling too. URL silently removes dot segments,
    // empty credentials, default ports and some control characters.
    if (
      url.origin === 'https://ko-fi.com' &&
      /^\/[a-zA-Z0-9][a-zA-Z0-9_-]*\/?$/.test(url.pathname) &&
      value === url.origin + url.pathname
    ) {
      return value.replace(/\/$/, '');
    }
  } catch {
    // An invalid deployment override must never interrupt play.
  }
  return DEFAULT_TIP_JAR;
}

export const tipJarUrl = resolveTipJarUrl(import.meta.env.VITE_TIP_JAR_URL);
