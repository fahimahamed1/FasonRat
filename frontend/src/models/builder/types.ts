export const MAX_APP_NAME_LENGTH = 50;
export const MAX_ICON_SIZE = 5 * 1024 * 1024;
export const APP_NAME_PATTERN = /^[\w\s.-]+$/;
export const URL_PATTERN = /^https?:\/\/.+/;

export const BUILD_STEPS = ['checking', 'configuring', 'patching', 'signing'] as const;
export type BuildStep = (typeof BUILD_STEPS)[number];

export const STEP_LABELS: Record<BuildStep, string> = {
  checking: 'Checking Prerequisites',
  configuring: 'Configuring APK',
  patching: 'Patching Configuration',
  signing: 'Signing APK',
};

export interface BuildProgress {
  step: string;
  message: string;
  complete: boolean;
  error: string | null;
  time: string;
  appName?: string;
}

export interface ServerUrlInfo {
  detected: string;
  lanIp: string | null;
  port: number;
  protocol: string;
  alternatives: string[];
  showServerUrl: boolean;
}

export interface SigningOptions {
  v1Enabled: boolean;
  v2Enabled: boolean;
  v3Enabled: boolean;
  v31Enabled: boolean;
  v1Alias: string;
}

export const DEFAULT_SIGNING_OPTIONS: SigningOptions = {
  v1Enabled: true,
  v2Enabled: true,
  v3Enabled: true,
  v31Enabled: false,
  v1Alias: 'CERT',
};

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

export interface BuilderFormState {
  serverUrl: string;
  homePageUrl: string;
  appName: string;
  iconFile: File | null;
  signing: SigningOptions;
  capabilities: CapabilityToggles;
}

export type FieldErrors = Partial<Record<keyof BuilderFormState, string>>;
