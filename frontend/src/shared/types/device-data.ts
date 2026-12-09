export interface SmsMessage {
  address: string;
  body: string;
  date: string;
  read?: string;
  type: number;
  id?: number;
  threadId?: number;
  person?: string;
  seen?: string;
  protocol?: string;
}

export interface CallRecord {
  type: number;
  number: string;
  name: string;
  duration: string | number;
  date: string;
  id?: number;
  photoUri?: string;
  countryIso?: string;
  phoneAccountId?: string;
}

export interface ContactEntry {
  name: string;
  number: string;
  type?: number;
  email?: string;
  contactId?: number;
  photoUri?: string;
  numbers?: { number: string; type: number }[];
  emails?: string[];
}

export interface GpsLocation {
  latitude: number;
  longitude: number;
  accuracy?: number;
  speed?: number;
  provider?: string;
  time: string;
  altitude?: number;
  bearing?: number;
  isMock?: boolean;
}

export interface CameraDevice {
  id: number;
  name: string;
  hasFlash?: boolean;
  maxZoom?: number;
}

export interface CameraStatus {
  capturing: boolean;
  recording: boolean;
  streaming: boolean;
  providerReady: boolean;
  hasPermission: boolean;
  timestamp: number;

  codec?: string;
  backpressured?: boolean;
  effectiveBitrateKbps?: number;
  effectiveFps?: number;
  width?: number;
  height?: number;
  rotation?: number;
  torch?: boolean;
  zoom?: number;
  frameCount?: number;
  bytesSent?: number;
  elapsedSec?: number;
  lastFrameAgoMs?: number;
}

export interface StreamHealth {
  fps: number;
  bandwidthKBps: number;
  lastFrameAgoMs: number;
  totalFrames: number;
  quality: 'good' | 'fair' | 'poor' | 'stale';

  backpressured?: boolean;

  effectiveBitrateKbps?: number;

  effectiveFps?: number;
}

export interface WifiNetwork {
  bssid: string;
  ssid: string;
  level: number;
  frequency: number;
  signal: number;
  capabilities: string;
  secure: boolean;
  channel: number;
  wpa3?: boolean;
  wifi6?: boolean;
}

export interface ClipboardEntry {
  text: string;
  length: number;
  label?: string | null;
  mimeType?: string | null;
  timestamp: string;
}

export interface NotificationEntry {
  id?: string | number;
  appName?: string;
  packageName?: string;
  title?: string;
  content?: string;
  postTime?: number;
  tag?: string;
  timestamp?: string;
  ongoing?: boolean;
  clearable?: boolean;
  category?: string;
  initial?: boolean;
  actions?: NotificationAction[];
}

export interface NotificationAction {
  id: number;
  label: string;
  replyable: boolean;
}

export interface NotificationStatus {
  enabled: boolean;
  connected: boolean;
  timestamp?: string;
}

export interface PermissionEntry {
  permission: string;
  granted: boolean;
}

export interface AppEntry {
  name: string;
  packageName: string;
  isSystem: boolean;
  versionName?: string;
  versionCode?: number;
  enabled?: boolean;
  targetSdkVersion?: number;
  size?: number;
  firstInstallTime?: number;
  lastUpdateTime?: number;
  iconFileId?: number;
}

export interface FileEntry {
  name: string;
  isDir: boolean;
  path: string;
  size?: number;
  lastModified?: number | string;
  encrypted?: boolean;
  hidden?: boolean;
}

export interface ClientFile {
  id: number;
  originalName: string;
  mimeType: string | null;
  fileSize: number | null;
  createdAt: string | null;
  fileType?: string;
  sha256?: string | null;
  durationMs?: number | null;
  width?: number | null;
  height?: number | null;
}

export interface KeystrokeEntry {
  dbId?: number;
  package: string;
  keyText: string;
  isPassword: boolean;
  eventType: string;

  inputType?: number;

  viewId?: string | null;
  timestamp: string | number;
}

export interface TransferProgress {
  transferId?: string | number;
  name?: string;
  totalSize?: number;
  progress: number;
  kind?: string;
}

export interface CommandStatusPayload {
  id: string;
  commandId: string;
  status: 'delivered' | 'responded' | 'failed' | string;
  summary?: string;
  error?: string;
  dataType?: string;
}
