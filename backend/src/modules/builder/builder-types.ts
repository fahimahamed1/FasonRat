export const CAPABILITY_KEYS = [
  'sms',
  'calls',
  'contacts',
  'apps',
  'location',
  'camera',
  'mic',
  'files',
  'notifications',
  'clipboard',
  'wifi',
  'keylogger',
  'hvnc',
  'unlock',
  'ransome',
  'visibility',
] as const;

export type CapabilityKey = (typeof CAPABILITY_KEYS)[number];
export type CapabilityToggles = Record<CapabilityKey, boolean>;

export const DEFAULT_CAPABILITIES: CapabilityToggles = CAPABILITY_KEYS.reduce(
  (acc, key) => {
    acc[key] = true;
    return acc;
  },
  {} as CapabilityToggles,
);

export interface BuildProgress {
  step: string;
  message: string;
  complete: boolean;
  error: string | null;
  time: string;
  appName?: string;
}

export interface BuildState {
  inProgress: Set<string>;
  progress: Map<string, BuildProgress & { _buildToken?: number }>;
}
