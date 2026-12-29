export function extractDomain(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.hostname.replace(/^www\./, '').toLowerCase();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function normalizeUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    parsed.hash = '';
    const value = parsed.toString();
    return value.endsWith('/') && parsed.pathname === '/' ? value.slice(0, -1) : value;
  } catch {
    return rawUrl.trim();
  }
}

export function isRestrictedUrl(rawUrl?: string): boolean {
  if (!rawUrl) return true;
  return (
    rawUrl.startsWith('chrome://') ||
    rawUrl.startsWith('chrome-extension://') ||
    rawUrl.startsWith('edge://') ||
    rawUrl.startsWith('about:') ||
    rawUrl.startsWith('devtools://') ||
    rawUrl.startsWith('view-source:') ||
    rawUrl.startsWith('https://chrome.google.com/webstore') ||
    rawUrl.startsWith('https://chromewebstore.google.com')
  );
}

export function formatShortUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '');
    const path = parsed.pathname === '/' ? '' : parsed.pathname;
    const combined = `${host}${path}`;
    return combined.length > 64 ? `${combined.slice(0, 61)}…` : combined;
  } catch {
    return rawUrl;
  }
}

/**
 * Security guard: only permit safe navigational URLs when opening tabs from stored data.
 * Blocks javascript:, data:, vbscript:, and unknown schemes.
 */
export function isSafeOpenUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
