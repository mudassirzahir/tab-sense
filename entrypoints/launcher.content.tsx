import '@/src/style.css';
import { createRoot, type Root } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/sandbox';
import { createShadowRootUi } from 'wxt/client';
import { OverlayHost, type ToastState } from '@/src/components/OverlayHost';
import { isContentScriptMessage, type ContentScriptMessage } from '@/src/types/messages';
import type { LauncherMode } from '@/src/types/launcher';

declare global {
  interface Window {
    __tabSenseOverlayInitialized?: boolean;
  }
}

export default defineContentScript({
  matches: ['<all_urls>'],
  registration: 'runtime',
  cssInjectionMode: 'ui',
  main(ctx) {
    // Prevent duplicate listeners if executeScript runs more than once on a tab
    if (window.__tabSenseOverlayInitialized) {
      return;
    }
    window.__tabSenseOverlayInitialized = true;

    let openMode: LauncherMode | null = null;
    let cycleSignal: { seq: number; direction: 'next' | 'prev' } | null = null;
    let cycleSeq = 0;
    let toast: ToastState | null = null;
    let toastTimer: number | undefined;
    let root: Root | null = null;
    let mounted = false;
    let uiRef: Awaited<ReturnType<typeof createShadowRootUi<Root>>> | null = null;
    let mountingPromise: Promise<void> | null = null;

    const pendingMessages: ContentScriptMessage[] = [];

    function render() {
      if (!root) return;
      root.render(
        <OverlayHost
          openMode={openMode}
          cycleSignal={cycleSignal}
          onClose={close}
          toast={toast}
          onNotify={showToast}
        />,
      );
    }

    function close() {
      openMode = null;
      render();
    }

    function showToast(message: string, tone: 'info' | 'success' | 'warning' = 'info') {
      toast = { message, tone };
      if (toastTimer) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => {
        toast = null;
        render();
      }, 2400);
      ensureMountedAndRender();
    }

    function applyMessage(message: ContentScriptMessage) {
      if (message.type === 'TOGGLE_LAUNCHER_OVERLAY') {
        const target = message.payload.mode;
        if (openMode === target && message.payload.cycleIfOpen && target === 'switcher') {
          cycleSeq++;
          cycleSignal = { seq: cycleSeq, direction: message.payload.reverse ? 'prev' : 'next' };
        } else {
          openMode = openMode === target ? null : target;
          if (openMode) {
            cycleSignal = null;
          }
        }
        ensureMountedAndRender();
        return;
      }

      if (message.type === 'CYCLE_SWITCHER') {
        if (openMode === 'switcher') {
          cycleSeq++;
          cycleSignal = { seq: cycleSeq, direction: message.payload.direction };
          render();
        }
        return;
      }

      if (message.type === 'SHOW_TOAST') {
        showToast(message.payload.message, message.payload.tone ?? 'info');
      }
    }

    function ensureMountedAndRender() {
      if (mounted && root) {
        render();
        return;
      }
      if (uiRef) {
        uiRef.mount();
        return;
      }
      if (!mountingPromise) {
        mountingPromise = createShadowRootUi<Root>(ctx, {
          name: 'tab-sense-launcher',
          position: 'inline',
          anchor: 'body',
          onMount(container) {
            const app = document.createElement('div');
            container.append(app);
            root = createRoot(app);
            mounted = true;
            render();
            return root;
          },
          onRemove(existingRoot) {
            existingRoot?.unmount();
            root = null;
            mounted = false;
          },
        }).then((ui) => {
          uiRef = ui;
          ui.mount();
          while (pendingMessages.length > 0) {
            const next = pendingMessages.shift();
            if (next) applyMessage(next);
          }
          render();
        });
      }
    }

    // Register listener SYNCHRONOUSLY so the very first message after executeScript is never missed!
    browser.runtime.onMessage.addListener((message: unknown) => {
      if (!isContentScriptMessage(message)) return undefined;

      if (!uiRef && !mounted) {
        pendingMessages.push(message);
        ensureMountedAndRender();
        return { success: true };
      }

      applyMessage(message);
      return { success: true };
    });

    // Begin preparing Shadow DOM UI immediately in the background of this tab
    ensureMountedAndRender();
  },
});
