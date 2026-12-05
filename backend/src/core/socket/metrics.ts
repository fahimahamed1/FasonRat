export interface ActiveTransferSnapshot {
  deviceId: string;
  transferId: number;
  kind: string;
  startedAt: number;
  framesRelayed: number;
  bytesRelayed: number;
  keyframesRelayed: number;
  lastFrameAt: number;
  fps: number;
}

export interface TransportMetricsSnapshot {
  frames: {
    sent: number;
    retransmitted: number;
    received: number;
    duplicates: number;
    corrupt: number;
    acksSent: number;
    acksReceived: number;
  };
  bytes: {
    sent: number;
    received: number;
  };
  streams: {
    active: number;
    activeList: ActiveTransferSnapshot[];
    staleStreamFrames: number;
    ended: number;
  };
  commands: {
    sent: number;
    acked: number;
    responded: number;
    failed: number;
  };
  panel: {
    replays: number;
    resyncs: number;
    recordedEvents: number;
  };
  startedAt: number;
}

type CounterKey =
  | 'framesSent'
  | 'framesRetransmitted'
  | 'framesReceived'
  | 'duplicates'
  | 'corruptFrames'
  | 'acksSent'
  | 'acksReceived'
  | 'bytesSent'
  | 'bytesReceived'
  | 'staleStreamFrames'
  | 'streamsEnded'
  | 'commandsSent'
  | 'commandsAcked'
  | 'commandsResponded'
  | 'commandsFailed'
  | 'panelReplays'
  | 'panelResyncs'
  | 'panelRecordedEvents';

const counters: Record<CounterKey, number> = {
  framesSent: 0,
  framesRetransmitted: 0,
  framesReceived: 0,
  duplicates: 0,
  corruptFrames: 0,
  acksSent: 0,
  acksReceived: 0,
  bytesSent: 0,
  bytesReceived: 0,
  staleStreamFrames: 0,
  streamsEnded: 0,
  commandsSent: 0,
  commandsAcked: 0,
  commandsResponded: 0,
  commandsFailed: 0,
  panelReplays: 0,
  panelResyncs: 0,
  panelRecordedEvents: 0,
};

let startedAt = Date.now();
let activeProvider: () => ActiveTransferSnapshot[] = () => [];

export const transportMetrics = {
  bump(key: CounterKey, amount = 1): void {
    counters[key] += amount;
  },
  setActiveProvider(provider: () => ActiveTransferSnapshot[]): void {
    activeProvider = provider;
  },
  snapshot(): TransportMetricsSnapshot {
    const activeList = activeProvider();
    return {
      frames: {
        sent: counters.framesSent,
        retransmitted: counters.framesRetransmitted,
        received: counters.framesReceived,
        duplicates: counters.duplicates,
        corrupt: counters.corruptFrames,
        acksSent: counters.acksSent,
        acksReceived: counters.acksReceived,
      },
      bytes: {
        sent: counters.bytesSent,
        received: counters.bytesReceived,
      },
      streams: {
        active: activeList.length,
        activeList,
        staleStreamFrames: counters.staleStreamFrames,
        ended: counters.streamsEnded,
      },
      commands: {
        sent: counters.commandsSent,
        acked: counters.commandsAcked,
        responded: counters.commandsResponded,
        failed: counters.commandsFailed,
      },
      panel: {
        replays: counters.panelReplays,
        resyncs: counters.panelResyncs,
        recordedEvents: counters.panelRecordedEvents,
      },
      startedAt,
    };
  },
  reset(): void {
    for (const key of Object.keys(counters) as CounterKey[]) counters[key] = 0;

    startedAt = Date.now();
  },
};
