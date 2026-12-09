export interface ClientDevice {
  id: string;
  ownerId: string | null;
  ip: string;
  country: string | null;
  city: string | null;
  timezone: string | null;
  deviceModel: string | null;
  deviceBrand: string | null;
  deviceVersion: string | null;
  online: boolean;
  firstSeen: string;
  lastSeen: string;
  reconnectCount: number;
  visibilityHidden: boolean;
  cameraPermission: boolean;
  currentPath: string;
  gpsInterval: number;
}

export interface DeviceInfo {
  brand?: string;
  model?: string;
  device?: string;
  manufacturer?: string;
  product?: string;
  board?: string;
  hardware?: string;
  androidVersion?: string;
  sdkLevel?: number;
  securityPatch?: string;
  buildId?: string;
  buildFingerprint?: string;
  serial?: string;
  battery?: {
    level: number;
    charging: boolean;
    health: string;
    status?: string;
    temperature?: number;
    voltage?: number;
    technology?: string;
  };
  memory?: { total: number; free: number; used: number; usedPercent: number; lowMemory: boolean; threshold?: number };
  storage?: {
    total: number;
    free: number;
    used: number;
    usedPercent: number;
    hasSdCard: boolean;
    externalTotal?: number;
    externalFree?: number;
    externalUsed?: number;
  };
  network?: {
    connected: boolean;
    type: string;
    subtype?: string;
    carrier?: string;
    ipAddress?: string;
    macAddress?: string;
    wifi?: {
      ssid?: string;
      bssid?: string;
      rssi?: number;
      linkSpeed?: number;
      frequency?: number;
      ip?: string;
      mac?: string;
    };
  };
  screen?: {
    width: number;
    height: number;
    density: number;
    densityDpi?: number;
    scaledDensity?: number;
    xdpi?: number;
    ydpi?: number;
    orientation?: string;
    rotation?: number;
    refreshRate?: number;
  };
  phone?: {
    networkOperatorName?: string;
    networkCountryIso?: string;
    simCountryIso?: string;
    phoneType?: string;
    networkType?: string;
    simOperator?: string;
    simOperatorCode?: string;
    simState?: string;
    imei?: string;
    line1Number?: string;
    simSerial?: string;
  };
  system?: {
    timezone?: string;
    timezoneOffset?: number;
    locale?: string;
    language?: string;
    country?: string;
    uptime?: number;
    uptimeFormatted?: string;
    bootTime?: number;
    rooted?: boolean;
    adbEnabled?: boolean;
    developerMode?: boolean;
    airplaneMode?: boolean;
    bootCompleted?: boolean;
  };
  cpu?: {
    abi?: string;
    abis?: string;
    cores?: number;
    maxFreq?: number;
    minFreq?: number;
    curFreq?: number;
    model?: string;
  };
  gpu?: { version?: string; glEsVersion?: string; renderer?: string; vendor?: string };
  accounts?: Array<{ name: string; type: string }>;
  collectedAt?: number;
}

export interface DashboardData {
  onlineClients: ClientDevice[];
  offlineClients: ClientDevice[];
  stats: {
    totalClients: number;
    onlineClients: number;
    offlineClients: number;
    totalLogs: number;
    todayLogs: number;
    totalUsers: number;
    totalAdmins: number;
    uptime: number;
    memoryUsage: number;
  };
}

export interface DeviceOutletContext {
  client: ClientDevice | null;
  clientId: string;
  loadClient: () => void;
  online: boolean;
}
