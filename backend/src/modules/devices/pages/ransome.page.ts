import { getState } from '../client-repository.js';
import type { PageHandler } from './_shared.js';

export interface RansomeStatus {
  state: string;
  manifestId?: string | null;
  startedAt?: number | null;
  finishedAt?: number | null;
  note?: string | null;
  hasKey?: boolean;
  disableCameraApplied?: boolean;
  capabilities?: Record<string, boolean> | null;
  overlayShown?: boolean;
  error?: string | null;
}

export interface RansomeEvent {
  at: number;
  action: string;
  manifestId?: string | null;
  ok: boolean;
  detail?: string | null;
}

export interface RansomeNote {
  text: string;
  updatedAt: number;
}

const UNKNOWN_STATUS: RansomeStatus = { state: 'unknown' };

export const ransome: PageHandler = (id, _client) => {
  const status = getState<RansomeStatus>(id, 'ransome_status') ?? UNKNOWN_STATUS;
  const note = getState<RansomeNote | null>(id, 'ransome_note') ?? null;
  const events = getState<RansomeEvent[]>(id, 'ransome_events') ?? [];
  return {
    status,
    note,
    events,
  };
};
