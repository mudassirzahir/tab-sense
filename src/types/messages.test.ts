import { describe, expect, it } from 'vitest';
import { isExtensionMessage } from './messages';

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
});
