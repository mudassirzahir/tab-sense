import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/sandbox';
import { CHROME_GROUP_HEX, SWITCHER_CARD_METRICS, TS_TOKENS } from '@/src/lib/theme/tokens';
import type { LauncherItem, LauncherQueryResponse } from '@/src/types/launcher';
import { isContentScriptMessage, type ExtensionMessageResponse } from '@/src/types/messages';
import type {
  SwitcherCardSize,
  SwitcherLayout,
  SwitcherOrder,
  ThemeMode,
} from '@/src/types/policy';
import { formatIdleDuration } from '@/src/lib/utils/policyMatch';

declare global {
  interface Window {
    __tabSenseSwitcherReady?: boolean;
  }
}

const STYLES = `
:host { all: initial; }
*, *::before, *::after { box-sizing: border-box; }
.ts-backdrop {
  position: fixed; inset: 0; z-index: 2147483647;
  display: flex; align-items: center; justify-content: center;
  padding: 24px;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  background: rgba(9, 9, 11, 0.42);
  backdrop-filter: blur(5px);
  animation: ts-fade 100ms ease-out;
  --bg: ${TS_TOKENS.light.surface}; --surface: ${TS_TOKENS.light.surface2}; --surface-2: ${TS_TOKENS.light.border};
  --border: ${TS_TOKENS.light.border}; --text: ${TS_TOKENS.light.text}; --muted: ${TS_TOKENS.light.muted};
  --accent: ${TS_TOKENS.light.accent}; --accent-soft: ${TS_TOKENS.light.accentSoft};
  --warn: ${TS_TOKENS.light.warn}; --ok: ${TS_TOKENS.light.ok}; --danger: ${TS_TOKENS.light.danger};
  --scroll: ${TS_TOKENS.light.scroll};
  --card-w: 212px; --thumb-h: 118px; --shell-max: 1020px; --track-min-h: 204px;
  color-scheme: light;
}
.ts-backdrop.dark {
  background: rgba(0, 0, 0, 0.64);
  --bg: ${TS_TOKENS.dark.surface}; --surface: ${TS_TOKENS.dark.surface2}; --surface-2: #27272a;
  --border: ${TS_TOKENS.dark.border}; --text: ${TS_TOKENS.dark.text}; --muted: ${TS_TOKENS.dark.muted};
  --accent: ${TS_TOKENS.dark.accent}; --accent-soft: ${TS_TOKENS.dark.accentSoft};
  --warn: ${TS_TOKENS.dark.warn}; --ok: ${TS_TOKENS.dark.ok}; --danger: ${TS_TOKENS.dark.danger};
  --scroll: ${TS_TOKENS.dark.scroll};
  color-scheme: dark;
}
@keyframes ts-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes ts-pop { from { opacity: 0; transform: translateY(-4px) scale(0.988); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes ts-shimmer { 0% { opacity: 0.45; } 50% { opacity: 0.9; } 100% { opacity: 0.45; } }
.ts-shell {
  width: 100%; max-width: var(--shell-max); max-height: 82vh;
  display: flex; flex-direction: column; overflow: hidden;
  background: var(--bg); color: var(--text);
  border: 1px solid var(--border); border-radius: 12px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.36);
  animation: ts-pop 130ms cubic-bezier(0.16, 1, 0.3, 1);
}
.ts-shell.layout-icons { max-width: 720px; }
.ts-shell.layout-list { max-width: 580px; }
.ts-head {
  display: flex; align-items: center; gap: 10px;
  padding: 10px 14px; border-bottom: 1px solid var(--border); flex-shrink: 0;
}
.ts-brand { width: 20px; height: 20px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
.ts-input {
  flex: 1; min-width: 0; border: 0; outline: 0; background: transparent;
  color: var(--text); font-size: 13.5px; font-family: inherit;
}
.ts-input::placeholder { color: var(--muted); }
.ts-controls { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
.ts-btn {
  appearance: none; border: 1px solid var(--border); background: var(--surface);
  color: var(--muted); border-radius: 6px; padding: 4px 8px;
  font-size: 10.5px; font-weight: 500; font-family: inherit; cursor: pointer;
  display: inline-flex; align-items: center; gap: 4px; line-height: 1.2;
  transition: background-color 110ms ease, color 110ms ease, border-color 110ms ease, transform 100ms ease;
}
.ts-btn:hover { color: var(--text); border-color: var(--muted); }
.ts-btn:active { transform: scale(0.97); }
.ts-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.ts-btn.active { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }
.ts-btn.warn-active { background: rgba(217,119,6,0.14); color: var(--warn); border-color: var(--warn); }
.ts-seg { display: inline-flex; gap: 2px; padding: 2px; border-radius: 7px; background: var(--surface); border: 1px solid var(--border); }
.ts-seg .ts-btn { border: 0; background: transparent; padding: 3px 7px; }
.ts-seg .ts-btn.active { background: var(--bg); color: var(--text); box-shadow: 0 1px 2px rgba(0,0,0,0.08); }
.ts-body {
  flex: 1; min-height: 0; overflow: auto;
  scrollbar-width: thin; scrollbar-color: var(--scroll) transparent;
}
.ts-body::-webkit-scrollbar { width: 7px; height: 7px; }
.ts-body::-webkit-scrollbar-track { background: transparent; }
.ts-body::-webkit-scrollbar-thumb { background: var(--scroll); border-radius: 999px; border: 2px solid transparent; background-clip: content-box; }
.ts-body.layout-cards {
  padding: 20px 0 18px;
  overflow-x: auto; overflow-y: hidden;
  display: flex; align-items: center;
  mask-image: linear-gradient(to right, transparent 0, #000 24px, #000 calc(100% - 24px), transparent 100%);
  -webkit-mask-image: linear-gradient(to right, transparent 0, #000 24px, #000 calc(100% - 24px), transparent 100%);
}
.ts-body.layout-icons { padding: 16px; overflow-y: auto; overflow-x: hidden; }
.ts-body.layout-list { padding: 8px; overflow-y: auto; overflow-x: hidden; }
.ts-track {
  display: flex; align-items: stretch; gap: 14px;
  width: max-content; padding: 8px 28px;
  min-height: var(--track-min-h);
}
/* FIXED UNIFORM CARD SLOT — zero layout shift / zero container wobble on selection! */
.ts-card {
  width: var(--card-w); flex: 0 0 var(--card-w);
  border-radius: 10px; border: 1px solid var(--border); background: var(--surface);
  overflow: hidden; cursor: pointer; text-align: left; padding: 0;
  font-family: inherit; color: var(--text);
  display: flex; flex-direction: column;
  opacity: 0.72;
  transform: scale(0.97);
  transform-origin: center center;
  will-change: transform, opacity;
  transition: transform 120ms cubic-bezier(0.16, 1, 0.3, 1), opacity 110ms ease, border-color 110ms ease, box-shadow 110ms ease;
}
.ts-card:hover { opacity: 0.96; }
.ts-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ts-card.selected {
  opacity: 1;
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent), 0 12px 26px rgba(0, 0, 0, 0.24);
  transform: scale(1.03);
  z-index: 2;
}
.ts-thumb {
  height: var(--thumb-h); width: 100%; background: var(--bg);
  display: flex; align-items: center; justify-content: center;
  position: relative; overflow: hidden; border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}
.ts-thumb img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; }
.ts-key {
  position: absolute; top: 6px; left: 6px;
  font-size: 9.5px; font-weight: 600; font-family: ui-monospace, monospace;
  background: rgba(9,9,11,0.76); color: #fafafa; padding: 2px 5px; border-radius: 4px;
  font-variant-numeric: tabular-nums;
}
.ts-status-icons { position: absolute; top: 6px; right: 6px; display: flex; gap: 3px; }
.ts-status-chip {
  width: 18px; height: 18px; border-radius: 4px;
  background: rgba(9,9,11,0.76); color: #fafafa;
  display: inline-flex; align-items: center; justify-content: center;
}
.ts-status-chip.muted { color: #fcd34d; }
.ts-status-chip.audible { color: #6ee7b7; }
.ts-pill {
  position: absolute; bottom: 6px; left: 6px;
  font-size: 9px; font-weight: 600; padding: 2px 6px; border-radius: 4px; color: #fff;
}
.ts-pill.exc { background: var(--warn); }
.ts-pill.pro { background: var(--ok); }
.ts-pill.cur { background: var(--accent); }
.ts-pill.slp { background: #52525b; }
.ts-meta { padding: 9px 10px; display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 0; }
.ts-title-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.ts-fav { width: 14px; height: 14px; border-radius: 3px; flex-shrink: 0; object-fit: contain; }
.ts-title { font-size: 11.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ts-sub { font-size: 10px; color: var(--muted); display: flex; justify-content: space-between; gap: 8px; font-variant-numeric: tabular-nums; }
.ts-sub-host { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ts-group-tag { display: inline-flex; align-items: center; gap: 4px; font-size: 9.5px; font-weight: 500; color: var(--muted); margin-top: auto; padding-top: 2px; }
.ts-dot { width: 7px; height: 7px; border-radius: 999px; flex-shrink: 0; }
.ts-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(116px, 1fr)); gap: 8px; }
.ts-tile {
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  padding: 12px 8px; border-radius: 10px; border: 1px solid var(--border);
  background: var(--surface); color: var(--text); cursor: pointer; font-family: inherit;
  text-align: center; transition: border-color 110ms ease, background-color 110ms ease, transform 100ms ease;
}
.ts-tile:hover { border-color: var(--muted); }
.ts-tile.selected { border-color: var(--accent); background: var(--accent-soft); box-shadow: 0 0 0 1px var(--accent); }
.ts-tile-ico { width: 38px; height: 38px; border-radius: 9px; border: 1px solid var(--border); background: var(--bg); display: flex; align-items: center; justify-content: center; position: relative; }
.ts-tile-dot { position: absolute; top: -3px; right: -3px; width: 9px; height: 9px; border-radius: 999px; border: 2px solid var(--surface); }
.ts-tile-title { font-size: 11px; font-weight: 500; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.25; width: 100%; }
.ts-row {
  width: 100%; display: flex; align-items: center; gap: 10px;
  padding: 8px 10px; border-radius: 8px; border: 1px solid transparent;
  background: transparent; color: var(--text); cursor: pointer; text-align: left; font-family: inherit;
  transition: background-color 100ms ease, border-color 100ms ease;
}
.ts-row.selected { background: var(--accent-soft); border-color: var(--accent); }
.ts-row:hover:not(.selected) { background: var(--surface); }
.ts-row-text { flex: 1; min-width: 0; }
.ts-row-sub { font-size: 10.5px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ts-row-meta { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
.ts-row-badge { font-size: 9.5px; font-weight: 500; padding: 2px 6px; border-radius: 4px; border: 1px solid var(--border); color: var(--muted); flex-shrink: 0; display: inline-flex; align-items: center; gap: 4px; }
.ts-row-badge.exc { color: var(--warn); border-color: var(--warn); }
.ts-row-badge.pro { color: var(--ok); border-color: var(--ok); }
.ts-row-actions { display: none; align-items: center; gap: 3px; }
.ts-row.selected .ts-row-actions { display: inline-flex; }
.ts-ico-btn {
  appearance: none; border: 1px solid var(--border); background: var(--bg);
  color: var(--muted); border-radius: 5px; width: 22px; height: 22px; padding: 0;
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}
.ts-ico-btn:hover { color: var(--text); border-color: var(--muted); }
.ts-ico-btn.danger:hover { color: var(--danger); border-color: var(--danger); }
.ts-skel { background: var(--surface-2); border-radius: 6px; animation: ts-shimmer 1.1s ease-in-out infinite; }
.ts-skel-card { width: var(--card-w); flex: 0 0 var(--card-w); border-radius: 10px; border: 1px solid var(--border); background: var(--surface); overflow: hidden; display: flex; flex-direction: column; }
.ts-skel-row { display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 8px; }
.ts-state { padding: 38px 20px; text-align: center; color: var(--muted); font-size: 12px; display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%; }
.ts-error { color: var(--danger); }
.ts-foot {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
  padding: 8px 14px; border-top: 1px solid var(--border); background: var(--surface);
  font-size: 10.5px; color: var(--muted); flex-shrink: 0; font-variant-numeric: tabular-nums;
}
.ts-hints { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.ts-hint { display: inline-flex; align-items: center; gap: 4px; }
.ts-mode-pill {
  font-size: 10px; font-weight: 500; padding: 1px 6px; border-radius: 4px;
  border: 1px solid var(--border); background: var(--bg); color: var(--text);
}
.ts-mode-pill.pinned { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
kbd {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 9.5px;
  padding: 1px 4px; border-radius: 4px; border: 1px solid var(--border); background: var(--bg); color: var(--text);
}
.ts-toast {
  position: fixed; bottom: 20px; right: 20px; z-index: 2147483647;
  padding: 9px 14px; border-radius: 8px; font-size: 12px; font-weight: 500;
  font-family: ui-sans-serif, system-ui, sans-serif;
  background: #18181b; color: #fafafa; border: 1px solid #3f3f46;
  box-shadow: 0 12px 30px rgba(0,0,0,0.3);
  animation: ts-pop 140ms cubic-bezier(0.16, 1, 0.3, 1);
}
.ts-toast.warning { border-color: #d97706; color: #fde68a; }
.ts-toast.success { border-color: #059669; color: #a7f3d0; }
@media (prefers-reduced-motion: reduce) {
  .ts-backdrop, .ts-shell, .ts-card, .ts-skel, .ts-toast { animation: none !important; transition: none !important; }
}
`;

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgIcon(paths: Array<[string, Record<string, string>]>, size = 12): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const [tag, attrs] of paths) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  }
  return svg;
}

function resolveDark(theme: ThemeMode): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
}

function createBrandSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  const r1 = document.createElementNS(SVG_NS, 'rect');
  r1.setAttribute('x', '7');
  r1.setAttribute('y', '4');
  r1.setAttribute('width', '13');
  r1.setAttribute('height', '11');
  r1.setAttribute('rx', '2.5');
  r1.setAttribute('fill', '#71717a');
  const r2 = document.createElementNS(SVG_NS, 'rect');
  r2.setAttribute('x', '4');
  r2.setAttribute('y', '9');
  r2.setAttribute('width', '13');
  r2.setAttribute('height', '11');
  r2.setAttribute('rx', '2.5');
  r2.setAttribute('fill', 'currentColor');
  const r3 = document.createElementNS(SVG_NS, 'rect');
  r3.setAttribute('x', '7');
  r3.setAttribute('y', '12.5');
  r3.setAttribute('width', '7');
  r3.setAttribute('height', '2');
  r3.setAttribute('rx', '1');
  r3.setAttribute('fill', '#3b82f6');
  svg.append(r1, r2, r3);
  return svg;
}

function createGlobeFallback(size: number): HTMLElement {
  const span = document.createElement('span');
  span.style.display = 'inline-flex';
  span.style.flexShrink = '0';
  span.style.opacity = '0.55';
  span.appendChild(
    svgIcon(
      [
        ['circle', { cx: '12', cy: '12', r: '9' }],
        ['path', { d: 'M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18' }],
      ],
      size,
    ),
  );
  return span;
}

function createFavicon(url: string | undefined, size = 14): HTMLElement {
  if (
    url &&
    (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:image/'))
  ) {
    const img = document.createElement('img');
    img.src = url;
    img.className = 'ts-fav';
    img.style.width = `${size}px`;
    img.style.height = `${size}px`;
    img.alt = '';
    img.onerror = () => img.replaceWith(createGlobeFallback(size));
    return img;
  }
  return createGlobeFallback(size);
}

function createHint(keys: string, label: string): HTMLSpanElement {
  const wrap = document.createElement('span');
  wrap.className = 'ts-hint';
  const kbd = document.createElement('kbd');
  kbd.textContent = keys;
  const txt = document.createElement('span');
  txt.textContent = label;
  wrap.append(kbd, txt);
  return wrap;
}

export default defineContentScript({
  matches: ['<all_urls>'],
  registration: 'runtime',
  main() {
    if (window.__tabSenseSwitcherReady) return;
    window.__tabSenseSwitcherReady = true;

    let hostEl: HTMLDivElement | null = null;
    let shadow: ShadowRoot | null = null;
    let backdropEl: HTMLDivElement | null = null;
    let shellEl: HTMLDivElement | null = null;
    let inputEl: HTMLInputElement | null = null;
    let bodyEl: HTMLDivElement | null = null;
    let orderBtnEl: HTMLButtonElement | null = null;
    let peekBtnEl: HTMLButtonElement | null = null;
    let pinBtnEl: HTMLButtonElement | null = null;
    let segEl: HTMLDivElement | null = null;
    let footHintsEl: HTMLDivElement | null = null;
    let footCountEl: HTMLSpanElement | null = null;
    let toastTimer: number | undefined;
    let queryTimer: number | undefined;
    let altReleaseBound = false;

    let isOpen = false;
    let pinnedOpen = false;
    let switching = false;
    let loading = false;
    let errorMsg: string | null = null;
    let items: LauncherItem[] = [];
    let totalOpenTabs = 0;
    let selectedIndex = 0;
    let query = '';
    let includeExcluded = false;
    let layout: SwitcherLayout = 'cards';
    let cardSize: SwitcherCardSize = 'comfortable';
    let order: SwitcherOrder = 'mru';
    let maxTabs = 20;
    let hoverSelect = false;
    let releaseToSwitch = true;
    let theme: ThemeMode = 'dark';
    let shortcuts = {
      quickExclude: 'e',
      peekExcluded: 'x',
      closeTab: 'd',
      toggleProtect: 'p',
      switchMode: 'Tab',
    };

    function onWindowKeyUp(e: KeyboardEvent) {
      if (!isOpen || !releaseToSwitch || pinnedOpen || switching) return;
      if (e.key === 'Alt') {
        e.preventDefault();
        void executeSelected();
      }
    }

    function ensureShadow(): ShadowRoot {
      if (shadow) return shadow;
      hostEl = document.createElement('div');
      hostEl.setAttribute('data-tab-sense-switcher', '');
      shadow = hostEl.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = STYLES;
      shadow.appendChild(style);
      document.documentElement.appendChild(hostEl);
      return shadow;
    }

    function showToast(message: string, tone: 'info' | 'success' | 'warning' = 'info') {
      const root = ensureShadow();
      root.querySelector('.ts-toast')?.remove();
      const toast = document.createElement('div');
      toast.className = `ts-toast ${tone}`;
      toast.textContent = message;
      root.appendChild(toast);
      if (toastTimer) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toast.remove(), 2200);
    }

    function close() {
      isOpen = false;
      pinnedOpen = false;
      switching = false;
      if (altReleaseBound) {
        window.removeEventListener('keyup', onWindowKeyUp, true);
        altReleaseBound = false;
      }
      if (queryTimer) window.clearTimeout(queryTimer);
      backdropEl?.remove();
      backdropEl = null;
      shellEl = null;
      inputEl = null;
      bodyEl = null;
      orderBtnEl = null;
      peekBtnEl = null;
      pinBtnEl = null;
      segEl = null;
      footHintsEl = null;
      footCountEl = null;
    }

    async function sendBg(message: unknown): Promise<ExtensionMessageResponse> {
      return (await browser.runtime.sendMessage(message)) as ExtensionMessageResponse;
    }

    async function executeSelected(idx = selectedIndex) {
      if (switching) return;
      const item = items[idx];
      if (!item) return;
      switching = true;
      try {
        await sendBg({ type: 'EXECUTE_LAUNCHER_ITEM', payload: { item } });
        close();
      } catch {
        switching = false;
        showToast('Could not switch tab', 'warning');
      }
    }

    async function fetchTabs(showSkeleton = false) {
      loading = showSkeleton || items.length === 0;
      errorMsg = null;
      if (loading) renderBody();
      try {
        const res = await sendBg({
          type: 'QUERY_LAUNCHER',
          payload: { mode: 'switcher', query, includeExcluded },
        });
        if (!res?.success || !res.data) {
          throw new Error(res?.message || 'Failed to load open tabs.');
        }
        const data = res.data as LauncherQueryResponse;
        items = data.items;
        totalOpenTabs = data.totalOpenTabs;
        layout = data.switcherLayout;
        if (data.switcherCardSize) cardSize = data.switcherCardSize;
        order = data.switcherOrder;
        maxTabs = data.switcherMaxTabs;
        hoverSelect = Boolean(data.switcherHoverSelect);
        releaseToSwitch = data.switcherReleaseToSwitch ?? true;
        theme = data.theme;
        if (data.inAppShortcuts) shortcuts = data.inAppShortcuts;
        if (selectedIndex >= items.length) selectedIndex = Math.max(0, items.length - 1);
      } catch (err) {
        errorMsg = err instanceof Error ? err.message : 'Unable to reach Tab Sense background.';
      } finally {
        loading = false;
        syncShellState();
        renderBody();
      }
    }

    function pinOpen() {
      if (!pinnedOpen) {
        pinnedOpen = true;
        syncShellState();
      }
    }

    function syncShellState() {
      const m = SWITCHER_CARD_METRICS[cardSize];
      if (backdropEl) {
        backdropEl.classList.toggle('dark', resolveDark(theme));
        backdropEl.style.setProperty('--card-w', `${m.width}px`);
        backdropEl.style.setProperty('--thumb-h', `${m.thumbHeight}px`);
        backdropEl.style.setProperty('--shell-max', `${m.shellMaxWidth}px`);
        backdropEl.style.setProperty('--track-min-h', `${m.minTrackHeight}px`);
      }
      if (shellEl) shellEl.className = `ts-shell layout-${layout}`;
      if (bodyEl) bodyEl.className = `ts-body layout-${layout}`;
      if (orderBtnEl) {
        orderBtnEl.textContent = order === 'mru' ? 'Recent' : 'Bar';
        orderBtnEl.title = `Order: ${order === 'mru' ? 'Most Recently Used' : 'Window Tab Bar'}`;
      }
      if (peekBtnEl) {
        peekBtnEl.classList.toggle('warn-active', includeExcluded);
        peekBtnEl.title = includeExcluded
          ? `Showing excluded tabs (Alt+${shortcuts.peekExcluded.toUpperCase()})`
          : `Show excluded tabs (Alt+${shortcuts.peekExcluded.toUpperCase()})`;
      }
      if (pinBtnEl) {
        pinBtnEl.classList.toggle('active', pinnedOpen || !releaseToSwitch);
        pinBtnEl.textContent = pinnedOpen ? 'Pinned' : releaseToSwitch ? 'Hold Alt' : 'Stay open';
        pinBtnEl.title = 'Pin switcher open so releasing Alt does not close it (Space)';
      }
      if (segEl) {
        segEl.querySelectorAll<HTMLButtonElement>('[data-layout]').forEach((b) => {
          b.classList.toggle('active', b.dataset.layout === layout);
        });
      }
      if (footHintsEl) {
        footHintsEl.replaceChildren(
          createHint('Alt+J', 'Cycle'),
          createHint('Space', 'Stay open'),
          createHint('1-9', 'Jump'),
          createHint(`Alt+${shortcuts.quickExclude.toUpperCase()}`, 'Exclude'),
          createHint('Enter', 'Switch'),
        );
      }
      if (footCountEl) {
        const modeTxt =
          releaseToSwitch && !pinnedOpen ? 'Release Alt to switch' : 'Enter to switch';
        const capTxt =
          !query.trim() && maxTabs > 0 && totalOpenTabs > items.length
            ? `Top ${items.length}/${totalOpenTabs}`
            : `${items.length}/${totalOpenTabs}`;
        footCountEl.textContent = `${modeTxt} • ${capTxt}`;
      }
    }

    function cycle(direction: 'next' | 'prev') {
      if (items.length === 0) return;
      selectedIndex =
        direction === 'prev'
          ? (selectedIndex - 1 + items.length) % items.length
          : (selectedIndex + 1) % items.length;
      updateSelectionInPlace();
    }

    function updateSelectionInPlace() {
      if (!bodyEl) return;
      const nodes = bodyEl.querySelectorAll<HTMLElement>('[data-idx]');
      nodes.forEach((node) => {
        const idx = Number(node.dataset.idx);
        const sel = idx === selectedIndex;
        node.classList.toggle('selected', sel);
        if (sel) node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
      });
    }

    async function mutateSelectedTab(action: 'exclude' | 'protect' | 'close', item: LauncherItem) {
      if (item.tabId === undefined) return;
      pinOpen();
      try {
        if (action === 'exclude') {
          await sendBg(
            item.isExcluded
              ? { type: 'REMOVE_EXCLUSION', payload: { tabId: item.tabId } }
              : { type: 'EXCLUDE_TAB', payload: { tabId: item.tabId, scope: 'session' } },
          );
          showToast(item.isExcluded ? 'Exclusion removed' : 'Excluded for this session', 'warning');
        } else if (action === 'protect') {
          const res = await sendBg({ type: 'TOGGLE_PROTECT_TAB', payload: { tabId: item.tabId } });
          const isPro = (res.data as { protected?: boolean } | undefined)?.protected;
          showToast(isPro ? 'Tab protected (keep awake)' : 'Protection removed', 'success');
        } else if (action === 'close') {
          await sendBg({ type: 'CLOSE_TAB', payload: { tabId: item.tabId } });
        }
        await fetchTabs(false);
      } catch {
        showToast('Action failed', 'warning');
      }
    }

    function renderSkeletons() {
      if (!bodyEl) return;
      const m = SWITCHER_CARD_METRICS[cardSize];
      if (layout === 'cards') {
        const track = document.createElement('div');
        track.className = 'ts-track';
        for (let i = 0; i < 5; i++) {
          const card = document.createElement('div');
          card.className = 'ts-skel-card';
          const img = document.createElement('div');
          img.className = 'ts-skel';
          img.style.height = `${m.thumbHeight}px`;
          img.style.borderRadius = '0';
          const bar = document.createElement('div');
          bar.className = 'ts-skel';
          bar.style.height = '10px';
          bar.style.margin = '12px 10px 6px';
          bar.style.width = '72%';
          const bar2 = document.createElement('div');
          bar2.className = 'ts-skel';
          bar2.style.height = '8px';
          bar2.style.margin = '0 10px 10px';
          bar2.style.width = '48%';
          card.append(img, bar, bar2);
          track.appendChild(card);
        }
        bodyEl.appendChild(track);
        return;
      }
      for (let i = 0; i < 5; i++) {
        const row = document.createElement('div');
        row.className = 'ts-skel-row';
        const ico = document.createElement('div');
        ico.className = 'ts-skel';
        ico.style.width = '16px';
        ico.style.height = '16px';
        const bar = document.createElement('div');
        bar.className = 'ts-skel';
        bar.style.height = '11px';
        bar.style.width = `${55 + (i % 3) * 12}%`;
        row.append(ico, bar);
        bodyEl.appendChild(row);
      }
    }

    function renderBody() {
      if (!bodyEl) return;
      bodyEl.replaceChildren();

      if (loading) {
        renderSkeletons();
        return;
      }

      if (errorMsg) {
        const st = document.createElement('div');
        st.className = 'ts-state ts-error';
        const msg = document.createElement('div');
        msg.textContent = errorMsg;
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'ts-btn';
        retry.textContent = 'Retry';
        retry.onclick = () => void fetchTabs(true);
        st.append(msg, retry);
        bodyEl.appendChild(st);
        return;
      }

      if (items.length === 0) {
        const st = document.createElement('div');
        st.className = 'ts-state';
        const msg = document.createElement('div');
        msg.textContent = query ? `No tabs match "${query}".` : 'No tabs available to switch.';
        st.appendChild(msg);
        if (query) {
          const clr = document.createElement('button');
          clr.type = 'button';
          clr.className = 'ts-btn';
          clr.textContent = 'Clear filter';
          clr.onclick = () => {
            query = '';
            if (inputEl) inputEl.value = '';
            void fetchTabs(false);
            inputEl?.focus();
          };
          st.appendChild(clr);
        }
        bodyEl.appendChild(st);
        return;
      }

      if (layout === 'cards') {
        const track = document.createElement('div');
        track.className = 'ts-track';
        items.forEach((item, idx) => {
          const card = document.createElement('button');
          card.type = 'button';
          card.dataset.idx = String(idx);
          card.className = `ts-card${idx === selectedIndex ? ' selected' : ''}`;
          card.onmouseenter = () => {
            if (hoverSelect && selectedIndex !== idx) {
              selectedIndex = idx;
              updateSelectionInPlace();
            }
          };
          card.onclick = () => void executeSelected(idx);

          const thumb = document.createElement('div');
          thumb.className = 'ts-thumb';
          if (item.previewUrl) {
            const img = document.createElement('img');
            img.src = item.previewUrl;
            img.alt = '';
            thumb.appendChild(img);
          } else {
            thumb.appendChild(createFavicon(item.favIconUrl, 26));
          }

          if (idx < 9) {
            const k = document.createElement('span');
            k.className = 'ts-key';
            k.textContent = String(idx + 1);
            thumb.appendChild(k);
          }

          if (item.pinned || item.muted || item.audible) {
            const sWrap = document.createElement('div');
            sWrap.className = 'ts-status-icons';
            if (item.pinned) {
              const p = document.createElement('span');
              p.className = 'ts-status-chip';
              p.title = 'Pinned';
              p.appendChild(
                svgIcon(
                  [
                    [
                      'path',
                      {
                        d: 'M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1V4H8v2h1z',
                      },
                    ],
                  ],
                  10,
                ),
              );
              sWrap.appendChild(p);
            }
            if (item.muted) {
              const m = document.createElement('span');
              m.className = 'ts-status-chip muted';
              m.title = 'Muted';
              m.appendChild(
                svgIcon(
                  [
                    ['path', { d: 'M11 5 6 9H2v6h4l5 4V5Z' }],
                    ['line', { x1: '22', y1: '9', x2: '16', y2: '15' }],
                    ['line', { x1: '16', y1: '9', x2: '22', y2: '15' }],
                  ],
                  10,
                ),
              );
              sWrap.appendChild(m);
            } else if (item.audible) {
              const a = document.createElement('span');
              a.className = 'ts-status-chip audible';
              a.title = 'Playing audio';
              a.appendChild(
                svgIcon(
                  [
                    ['path', { d: 'M11 5 6 9H2v6h4l5 4V5Z' }],
                    ['path', { d: 'M15.54 8.46a5 5 0 0 1 0 7.07' }],
                  ],
                  10,
                ),
              );
              sWrap.appendChild(a);
            }
            thumb.appendChild(sWrap);
          }

          if (item.isExcluded || item.isProtected || item.active || item.discarded) {
            const pill = document.createElement('span');
            pill.className = `ts-pill ${
              item.isExcluded ? 'exc' : item.isProtected ? 'pro' : item.active ? 'cur' : 'slp'
            }`;
            pill.textContent = item.isExcluded
              ? 'Excluded'
              : item.isProtected
                ? 'Protected'
                : item.active
                  ? 'Current'
                  : 'Sleeping';
            thumb.appendChild(pill);
          }

          const meta = document.createElement('div');
          meta.className = 'ts-meta';
          const trow = document.createElement('div');
          trow.className = 'ts-title-row';
          trow.appendChild(createFavicon(item.favIconUrl, 13));
          const title = document.createElement('span');
          title.className = 'ts-title';
          title.textContent = item.title || 'Untitled tab';
          trow.appendChild(title);
          meta.appendChild(trow);

          const sub = document.createElement('div');
          sub.className = 'ts-sub';
          const host = document.createElement('span');
          host.className = 'ts-sub-host';
          host.textContent = item.subtitle;
          sub.appendChild(host);
          if (item.idleMs !== undefined && !item.active) {
            const age = document.createElement('span');
            age.textContent = formatIdleDuration(item.idleMs);
            sub.appendChild(age);
          }
          meta.appendChild(sub);

          if (item.groupTitle && item.groupColor) {
            const gt = document.createElement('div');
            gt.className = 'ts-group-tag';
            const dot = document.createElement('span');
            dot.className = 'ts-dot';
            dot.style.background = CHROME_GROUP_HEX[item.groupColor] ?? '#71717a';
            const lbl = document.createElement('span');
            lbl.textContent = item.groupTitle;
            gt.append(dot, lbl);
            meta.appendChild(gt);
          }

          card.append(thumb, meta);
          track.appendChild(card);
        });
        bodyEl.appendChild(track);
        bodyEl.querySelector<HTMLElement>('.selected')?.scrollIntoView({ inline: 'nearest' });
        return;
      }

      if (layout === 'icons') {
        const grid = document.createElement('div');
        grid.className = 'ts-grid';
        items.forEach((item, idx) => {
          const tile = document.createElement('button');
          tile.type = 'button';
          tile.dataset.idx = String(idx);
          tile.title = item.title || 'Untitled tab';
          tile.className = `ts-tile${idx === selectedIndex ? ' selected' : ''}`;
          tile.onmouseenter = () => {
            if (hoverSelect) {
              selectedIndex = idx;
              updateSelectionInPlace();
            }
          };
          tile.onclick = () => void executeSelected(idx);

          const ico = document.createElement('div');
          ico.className = 'ts-tile-ico';
          ico.appendChild(createFavicon(item.favIconUrl, 20));
          if (item.isExcluded || item.isProtected || item.groupColor) {
            const dot = document.createElement('span');
            dot.className = 'ts-tile-dot';
            dot.style.background = item.isExcluded
              ? '#f59e0b'
              : item.isProtected
                ? '#10b981'
                : item.groupColor
                  ? CHROME_GROUP_HEX[item.groupColor]
                  : '#3b82f6';
            ico.appendChild(dot);
          }
          const title = document.createElement('span');
          title.className = 'ts-tile-title';
          title.textContent = item.title || 'Untitled tab';
          tile.append(ico, title);
          grid.appendChild(tile);
        });
        bodyEl.appendChild(grid);
        return;
      }

      items.forEach((item, idx) => {
        const row = document.createElement('div');
        row.setAttribute('role', 'button');
        row.tabIndex = 0;
        row.dataset.idx = String(idx);
        row.className = `ts-row${idx === selectedIndex ? ' selected' : ''}`;
        row.onmouseenter = () => {
          if (hoverSelect) {
            selectedIndex = idx;
            updateSelectionInPlace();
          }
        };
        row.onclick = () => void executeSelected(idx);
        row.appendChild(createFavicon(item.favIconUrl, 15));

        const text = document.createElement('div');
        text.className = 'ts-row-text';
        const title = document.createElement('div');
        title.className = 'ts-title';
        title.textContent = item.title || 'Untitled tab';
        const sub = document.createElement('div');
        sub.className = 'ts-row-sub';
        sub.textContent = item.subtitle;
        text.append(title, sub);
        row.appendChild(text);

        const metaWrap = document.createElement('div');
        metaWrap.className = 'ts-row-meta';

        if (item.isExcluded || item.isProtected || item.groupTitle) {
          const badge = document.createElement('span');
          badge.className = `ts-row-badge${item.isExcluded ? ' exc' : item.isProtected ? ' pro' : ''}`;
          if (!item.isExcluded && !item.isProtected && item.groupColor) {
            const dot = document.createElement('span');
            dot.className = 'ts-dot';
            dot.style.background = CHROME_GROUP_HEX[item.groupColor];
            badge.appendChild(dot);
          }
          const lbl = document.createElement('span');
          lbl.textContent = item.isExcluded
            ? 'Excluded'
            : item.isProtected
              ? 'Protected'
              : (item.groupTitle ?? '');
          badge.appendChild(lbl);
          metaWrap.appendChild(badge);
        }

        const actions = document.createElement('div');
        actions.className = 'ts-row-actions';
        actions.onclick = (e) => e.stopPropagation();

        const excBtn = document.createElement('button');
        excBtn.type = 'button';
        excBtn.className = 'ts-ico-btn';
        excBtn.title = item.isExcluded ? 'Remove exclusion' : 'Exclude (session)';
        excBtn.appendChild(
          svgIcon(
            [
              [
                'path',
                {
                  d: 'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94',
                },
              ],
              ['line', { x1: '1', y1: '1', x2: '23', y2: '23' }],
            ],
            12,
          ),
        );
        excBtn.onclick = () => void mutateSelectedTab('exclude', item);

        const proBtn = document.createElement('button');
        proBtn.type = 'button';
        proBtn.className = 'ts-ico-btn';
        proBtn.title = item.isProtected ? 'Remove protection' : 'Protect (keep awake)';
        proBtn.appendChild(
          svgIcon([['path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' }]], 12),
        );
        proBtn.onclick = () => void mutateSelectedTab('protect', item);

        const clsBtn = document.createElement('button');
        clsBtn.type = 'button';
        clsBtn.className = 'ts-ico-btn danger';
        clsBtn.title = 'Close tab';
        clsBtn.appendChild(
          svgIcon(
            [
              ['line', { x1: '18', y1: '6', x2: '6', y2: '18' }],
              ['line', { x1: '6', y1: '6', x2: '18', y2: '18' }],
            ],
            12,
          ),
        );
        clsBtn.onclick = () => void mutateSelectedTab('close', item);

        actions.append(excBtn, proBtn, clsBtn);
        metaWrap.appendChild(actions);
        row.appendChild(metaWrap);
        bodyEl?.appendChild(row);
      });
    }

    function openSwitcher() {
      const root = ensureShadow();
      isOpen = true;
      pinnedOpen = false;
      switching = false;
      query = '';
      selectedIndex = 0;
      items = [];

      backdropEl = document.createElement('div');
      backdropEl.className = `ts-backdrop${resolveDark(theme) ? ' dark' : ''}`;
      backdropEl.onmousedown = (e) => {
        if (e.target === backdropEl) close();
      };

      const onKey = (e: KeyboardEvent) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          close();
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          void executeSelected();
          return;
        }
        // Space (when input is empty) pins the switcher open so releasing Alt won't dismiss it
        if (e.key === ' ' && !query) {
          e.preventDefault();
          pinOpen();
          inputEl?.focus();
          return;
        }
        if (e.key === 'Tab') {
          e.preventDefault();
          cycle(e.shiftKey ? 'prev' : 'next');
          return;
        }
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          cycle('next');
          return;
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          cycle('prev');
          return;
        }
        if (!query && !e.altKey && !e.ctrlKey && !e.metaKey && /^[1-9]$/.test(e.key)) {
          const targetIdx = Number(e.key) - 1;
          if (targetIdx < items.length) {
            e.preventDefault();
            void executeSelected(targetIdx);
            return;
          }
        }
        if (e.altKey && !e.ctrlKey && !e.metaKey) {
          const k = e.key.toLowerCase();
          const sel = items[selectedIndex];
          if (k === 'j') {
            e.preventDefault();
            cycle(e.shiftKey ? 'prev' : 'next');
          } else if (k === shortcuts.quickExclude.toLowerCase() && sel) {
            e.preventDefault();
            void mutateSelectedTab('exclude', sel);
          } else if (k === shortcuts.toggleProtect.toLowerCase() && sel) {
            e.preventDefault();
            void mutateSelectedTab('protect', sel);
          } else if (k === shortcuts.closeTab.toLowerCase() && sel) {
            e.preventDefault();
            void mutateSelectedTab('close', sel);
          } else if (k === shortcuts.peekExcluded.toLowerCase()) {
            e.preventDefault();
            pinOpen();
            includeExcluded = !includeExcluded;
            syncShellState();
            void fetchTabs(false);
          }
        }
      };

      backdropEl.addEventListener('keydown', onKey);
      backdropEl.addEventListener('keyup', (e) => e.stopPropagation());
      backdropEl.addEventListener('keypress', (e) => e.stopPropagation());

      shellEl = document.createElement('div');
      shellEl.className = `ts-shell layout-${layout}`;

      const head = document.createElement('div');
      head.className = 'ts-head';
      const brand = document.createElement('div');
      brand.className = 'ts-brand';
      brand.appendChild(createBrandSvg());

      inputEl = document.createElement('input');
      inputEl.type = 'text';
      inputEl.className = 'ts-input';
      inputEl.placeholder = 'Filter open tabs… (Space to stay open)';
      inputEl.onmousedown = () => pinOpen();
      inputEl.oninput = () => {
        pinOpen();
        query = inputEl?.value ?? '';
        selectedIndex = 0;
        if (queryTimer) window.clearTimeout(queryTimer);
        queryTimer = window.setTimeout(() => void fetchTabs(false), 40);
      };

      const controls = document.createElement('div');
      controls.className = 'ts-controls';

      pinBtnEl = document.createElement('button');
      pinBtnEl.type = 'button';
      pinBtnEl.className = 'ts-btn';
      pinBtnEl.onclick = () => {
        pinnedOpen = !pinnedOpen;
        syncShellState();
        inputEl?.focus();
      };

      orderBtnEl = document.createElement('button');
      orderBtnEl.type = 'button';
      orderBtnEl.className = 'ts-btn';
      orderBtnEl.onclick = () => {
        pinOpen();
        order = order === 'mru' ? 'window' : 'mru';
        syncShellState();
        void sendBg({ type: 'UPDATE_SETTINGS', payload: { switcherOrder: order } }).then(() =>
          fetchTabs(false),
        );
        inputEl?.focus();
      };

      peekBtnEl = document.createElement('button');
      peekBtnEl.type = 'button';
      peekBtnEl.className = 'ts-btn';
      peekBtnEl.appendChild(
        svgIcon(
          [
            ['path', { d: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z' }],
            ['circle', { cx: '12', cy: '12', r: '3' }],
          ],
          12,
        ),
      );
      peekBtnEl.onclick = () => {
        pinOpen();
        includeExcluded = !includeExcluded;
        syncShellState();
        void fetchTabs(false);
        inputEl?.focus();
      };

      segEl = document.createElement('div');
      segEl.className = 'ts-seg';
      (['cards', 'icons', 'list'] as SwitcherLayout[]).forEach((modeKey) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.layout = modeKey;
        b.className = `ts-btn${layout === modeKey ? ' active' : ''}`;
        b.textContent = modeKey === 'cards' ? 'Cards' : modeKey === 'icons' ? 'Icons' : 'List';
        b.title = `Switch to ${modeKey} layout`;
        b.onclick = () => {
          pinOpen();
          layout = modeKey;
          syncShellState();
          renderBody();
          void sendBg({ type: 'UPDATE_SETTINGS', payload: { switcherLayout: modeKey } });
          inputEl?.focus();
        };
        segEl?.appendChild(b);
      });

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'ts-btn';
      closeBtn.title = 'Close (Esc)';
      closeBtn.textContent = 'Esc';
      closeBtn.onclick = close;

      controls.append(pinBtnEl, orderBtnEl, peekBtnEl, segEl, closeBtn);
      head.append(brand, inputEl, controls);

      bodyEl = document.createElement('div');
      bodyEl.className = `ts-body layout-${layout}`;

      const foot = document.createElement('div');
      foot.className = 'ts-foot';
      footHintsEl = document.createElement('div');
      footHintsEl.className = 'ts-hints';
      footCountEl = document.createElement('span');
      footCountEl.textContent = 'Tab Sense';
      foot.append(footHintsEl, footCountEl);

      shellEl.append(head, bodyEl, foot);
      backdropEl.appendChild(shellEl);
      root.appendChild(backdropEl);

      if (!altReleaseBound) {
        window.addEventListener('keyup', onWindowKeyUp, true);
        altReleaseBound = true;
      }

      syncShellState();
      inputEl.focus();
      requestAnimationFrame(() => inputEl?.focus());
      void fetchTabs(true);
    }

    browser.runtime.onMessage.addListener((message: unknown) => {
      if (!isContentScriptMessage(message)) return undefined;

      if (message.type === 'TOGGLE_LAUNCHER_OVERLAY') {
        if (message.payload.mode === 'switcher') {
          if (message.payload.theme) theme = message.payload.theme;
          if (message.payload.layout) layout = message.payload.layout;
          if (message.payload.cardSize) cardSize = message.payload.cardSize;
          if (typeof message.payload.releaseToSwitch === 'boolean') {
            releaseToSwitch = message.payload.releaseToSwitch;
          }
          if (typeof message.payload.hoverSelect === 'boolean') {
            hoverSelect = message.payload.hoverSelect;
          }

          if (isOpen && message.payload.cycleIfOpen) {
            cycle(message.payload.reverse ? 'prev' : 'next');
          } else if (isOpen) {
            close();
          } else {
            openSwitcher();
          }
        }
        return { success: true };
      }

      if (message.type === 'CYCLE_SWITCHER') {
        if (isOpen) cycle(message.payload.direction);
        return { success: true };
      }

      if (message.type === 'SHOW_TOAST') {
        showToast(message.payload.message, message.payload.tone ?? 'info');
        return { success: true };
      }

      return undefined;
    });
  },
});
