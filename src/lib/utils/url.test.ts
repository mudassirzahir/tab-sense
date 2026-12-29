import { describe, expect, it } from 'vitest';
import { extractDomain, isRestrictedUrl, isSafeOpenUrl, normalizeUrl } from './url';

describe('url helpers', () => {
  it('extracts normalized domains', () => {
    expect(extractDomain('https://www.GitHub.com/user/repo')).toBe('github.com');
    expect(extractDomain('chrome://extensions')).toBeUndefined();
  });

  it('normalizes urls by stripping hash and root trailing slash', () => {
    expect(normalizeUrl('https://example.com/#top')).toBe('https://example.com');
    expect(normalizeUrl('https://example.com/docs/#intro')).toBe('https://example.com/docs/');
  });

  it('detects restricted browser URLs', () => {
    expect(isRestrictedUrl('chrome://settings')).toBe(true);
    expect(isRestrictedUrl('https://chromewebstore.google.com/detail/xyz')).toBe(true);
    expect(isRestrictedUrl('https://developer.chrome.com/docs/extensions')).toBe(false);
  });

  it('allows only http and https URLs in isSafeOpenUrl', () => {
    expect(isSafeOpenUrl('https://github.com')).toBe(true);
    expect(isSafeOpenUrl('http://localhost:3000')).toBe(true);
    expect(isSafeOpenUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeOpenUrl('data:text/html,<h1>hi</h1>')).toBe(false);
    expect(isSafeOpenUrl(undefined)).toBe(false);
  });
});
