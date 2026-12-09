export interface FormattedClient {
  id: string;
  ownerId: string | null;
  ip: string | null;
  country: string | null;
  city: string | null;
  timezone: string | null;
  deviceModel: string | null;
  deviceBrand: string | null;
  deviceVersion: string | null;
  online: boolean;
  firstSeen: string | null;
  lastSeen: string | null;
  reconnectCount: number | null;
  visibilityHidden: boolean;
  cameraPermission: boolean;
  currentPath: string | null;
  gpsInterval: number | null;
}
