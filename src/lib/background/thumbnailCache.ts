import { browser } from 'wxt/browser';

const SESSION_KEY = 'tab_sense_thumbnails';
const MAX_CACHED_THUMBNAILS = 24;
const MIN_CAPTURE_INTERVAL_MS = 2500;

let lastCaptureAt = 0;

type ThumbnailMap = Record<string, { dataUrl: string; capturedAt: number }>;

async function getSessionMap(): Promise<ThumbnailMap> {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) {
    return {};
  }
  try {
    const result = await chrome.storage.session.get(SESSION_KEY);
    return (result[SESSION_KEY] as ThumbnailMap | undefined) ?? {};
  } catch {
    return {};
  }
}

async function setSessionMap(map: ThumbnailMap): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) {
    return;
  }
  try {
    await chrome.storage.session.set({ [SESSION_KEY]: map });
  } catch {
    // ignore quota or session unavailable errors
  }
}

/**
 * Captures a tiny JPEG preview for the active visible tab into RAM-only session storage.
 * Throttled and capped to keep background footprint minimal.
 */
export async function captureTabThumbnail(tabId: number, windowId?: number): Promise<void> {
  const now = Date.now();
  if (now - lastCaptureAt < MIN_CAPTURE_INTERVAL_MS) return;
  lastCaptureAt = now;

  try {
    const dataUrl = await browser.tabs.captureVisibleTab(windowId, {
      format: 'jpeg',
      quality: 35,
    });
    if (!dataUrl) return;

    const map = await getSessionMap();
    map[String(tabId)] = { dataUrl, capturedAt: now };

    // Keep only the most recent N thumbnails in memory
    const entries = Object.entries(map).sort((a, b) => b[1].capturedAt - a[1].capturedAt);
    const trimmed: ThumbnailMap = Object.fromEntries(entries.slice(0, MAX_CACHED_THUMBNAILS));
    await setSessionMap(trimmed);
  } catch {
    // Restricted pages or minimized windows cannot be captured
  }
}

export async function getAllThumbnails(): Promise<Record<string, string>> {
  const map = await getSessionMap();
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) {
    out[k] = v.dataUrl;
  }
  return out;
}

export async function removeTabThumbnail(tabId: number): Promise<void> {
  const map = await getSessionMap();
  const key = String(tabId);
  if (key in map) {
    delete map[key];
    await setSessionMap(map);
  }
}
