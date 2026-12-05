export interface PanelEventRecord {
  seq: number;
  event: string;
  payload: Record<string, unknown>;
  at: number;
}

export interface PanelReplayResult {
  events: PanelEventRecord[];
  resync: boolean;
  serverSeq: number;
}

const REPLAYABLE_EVENTS = new Set(['client:connect', 'client:disconnect', 'client:data', 'client:command']);

const CAPACITY = 2000;

export function isReplayableEvent(event: string): boolean {
  return REPLAYABLE_EVENTS.has(event);
}

export class PanelHistory {
  private rooms = new Map<string, PanelEventRecord[]>();
  private nextSeq = 1;

  record(rooms: string[], event: string, payload: Record<string, unknown>): number {
    if (!isReplayableEvent(event)) return 0;
    const seq = this.nextSeq++;
    const record: PanelEventRecord = { seq, event, payload, at: Date.now() };

    for (const room of rooms) {
      let buffer = this.rooms.get(room);
      if (!buffer) {
        buffer = [];
        this.rooms.set(room, buffer);
      }
      buffer.push(record);
      if (buffer.length > CAPACITY) buffer.splice(0, buffer.length - CAPACITY);
    }
    return seq;
  }

  replaySince(lastSeq: number, rooms: string[]): PanelReplayResult {
    const serverSeq = this.nextSeq - 1;
    if (lastSeq < 0) return { events: [], resync: false, serverSeq };

    const seen = new Set<number>();
    const merged: PanelEventRecord[] = [];
    let oldest = Number.POSITIVE_INFINITY;

    for (const room of rooms) {
      const buffer = this.rooms.get(room);
      if (!buffer) continue;
      if (buffer.length > 0) oldest = Math.min(oldest, buffer[0].seq);
      for (const record of buffer) {
        if (record.seq <= lastSeq || seen.has(record.seq)) continue;
        seen.add(record.seq);
        merged.push(record);
      }
    }

    merged.sort((a, b) => a.seq - b.seq);
    const resync = oldest === Number.POSITIVE_INFINITY ? false : oldest > lastSeq + 1;
    return { events: merged, resync, serverSeq };
  }

  currentSeq(): number {
    return this.nextSeq - 1;
  }

  forgetRoom(room: string): void {
    this.rooms.delete(room);
  }

  sweepStaleRooms(ttlMs: number = 30 * 60 * 1000): number {
    const now = Date.now();
    let swept = 0;
    for (const [room, buffer] of this.rooms) {
      if (buffer.length === 0) {
        this.rooms.delete(room);
        swept++;
        continue;
      }
      const oldest = buffer[0];
      if (now - oldest.at > ttlMs) {
        this.rooms.delete(room);
        swept++;
      }
    }
    return swept;
  }

  reset(): void {
    this.rooms.clear();
    this.nextSeq = 1;
  }
}
