import api from '@/lib/api-client';

export interface TransportStats {
  frames: {
    sent: number;
    retransmitted: number;
    received: number;
    duplicates: number;
    corrupt: number;
    acksSent: number;
    acksReceived: number;
  };
  bytes: { sent: number; received: number };
  streams: {
    active: number;
    activeList: Array<{ deviceId: string; transferId?: number; kind: string; startedAt: number }>;
    staleStreamFrames: number;
  };
  commands: { sent: number; acked: number; responded: number; failed: number };
  panel: { replays: number; resyncs: number; recordedEvents: number };
  since: number;
}

export const dashboardApi = {
  getData: () => api.get('/dashboard'),
  getTransport: () => api.get<TransportStats>('/stats/transport'),
};
