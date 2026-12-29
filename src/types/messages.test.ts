import { describe, expect, it } from 'vitest';
import { isContentScriptMessage, isExtensionMessage } from './messages';

describe('isExtensionMessage', () => {
  it('accepts valid SCHEDULE_ALARM messages', () => {
    expect(
      isExtensionMessage({
        type: 'SCHEDULE_ALARM',
        payload: { intentId: 'intent_123', remindAt: 1700000000000 },
      }),
    ).toBe(true);
  });

  it('accepts valid CANCEL_ALARM messages', () => {
    expect(
      isExtensionMessage({
        type: 'CANCEL_ALARM',
        payload: { intentId: 'intent_123' },
      }),
    ).toBe(true);
  });

  it('rejects malformed or unknown messages', () => {
    expect(isExtensionMessage(null)).toBe(false);
    expect(isExtensionMessage('SCHEDULE_ALARM')).toBe(false);
    expect(isExtensionMessage({ type: 'UNKNOWN', payload: {} })).toBe(false);
    expect(isExtensionMessage({ type: 'SCHEDULE_ALARM', payload: { intentId: 'x' } })).toBe(false);
    expect(isExtensionMessage({ type: 'CANCEL_ALARM', payload: { intentId: 42 } })).toBe(false);
  });

  it('accepts valid UPDATE_SETTINGS messages', () => {
    expect(
      isExtensionMessage({
        type: 'UPDATE_SETTINGS',
        payload: { switcherLayout: 'cards', switcherOrder: 'mru' },
      }),
    ).toBe(true);
  });
});

describe('isContentScriptMessage', () => {
  it('accepts CYCLE_SWITCHER and TOGGLE_LAUNCHER_OVERLAY messages', () => {
    expect(isContentScriptMessage({ type: 'CYCLE_SWITCHER', payload: { direction: 'next' } })).toBe(
      true,
    );
    expect(
      isContentScriptMessage({
        type: 'TOGGLE_LAUNCHER_OVERLAY',
        payload: { mode: 'switcher', cycleIfOpen: true },
      }),
    ).toBe(true);
    expect(
      isContentScriptMessage({ type: 'CYCLE_SWITCHER', payload: { direction: 'invalid' } }),
    ).toBe(false);
  });
});
