export type ExtensionMessage =
  | {
      type: 'SCHEDULE_ALARM';
      payload: {
        intentId: string;
        remindAt: number;
      };
    }
  | {
      type: 'CANCEL_ALARM';
      payload: {
        intentId: string;
      };
    };

export interface ExtensionMessageResponse {
  success: boolean;
}

export function isExtensionMessage(value: unknown): value is ExtensionMessage {
  if (typeof value !== 'object' || value === null || !('type' in value) || !('payload' in value)) {
    return false;
  }

  const candidate = value as { type: unknown; payload: unknown };
  if (typeof candidate.payload !== 'object' || candidate.payload === null) {
    return false;
  }

  const payload = candidate.payload as Record<string, unknown>;

  if (candidate.type === 'SCHEDULE_ALARM') {
    return typeof payload.intentId === 'string' && typeof payload.remindAt === 'number';
  }

  if (candidate.type === 'CANCEL_ALARM') {
    return typeof payload.intentId === 'string';
  }

  return false;
}
