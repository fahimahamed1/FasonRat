import type { Socket } from 'socket.io';
import type { Envelope } from './envelope.js';
import { envelopeToWire } from './envelope.js';
import { log, errMsg } from '../../../shared/logger/index.js';

export interface Link {
  emit(event: 'order' | 'event', env: Envelope, onAck?: () => void): void;
  send(frame: Buffer): boolean;
  isConnected(): boolean;
}

export class SocketLink implements Link {
  constructor(private socket: Socket) {}

  emit(event: 'order' | 'event', env: Envelope, onAck?: () => void): void {
    if (!this.isConnected()) return;
    try {
      this.socket.emit(event, envelopeToWire(env), onAck ? () => onAck() : undefined);
    } catch (err) {
      log.warn(`Emit failed: ${errMsg(err)}`);
    }
  }

  send(frame: Buffer): boolean {
    if (!this.isConnected()) return false;
    try {
      this.socket.emit('binary', frame);
      return true;
    } catch (err) {
      log.warn(`Binary send failed: ${errMsg(err)}`);
      return false;
    }
  }

  isConnected(): boolean {
    return this.socket.connected;
  }
}
