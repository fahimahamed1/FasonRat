import { errorEnvelope, type Envelope } from './envelope.js';
import type { Link } from './link.js';
import type { StreamRegistry } from '../transport/stream/stream-registry.js';
import { log, errMsg } from '../../../shared/logger/index.js';

export interface CommandHandler {
  type: string;
  handle(req: Envelope, link: Link, ctx: HandlerContext): Promise<void> | void;
  onEvent?(env: Envelope, link: Link, ctx: HandlerContext): Promise<void> | void;
}

export interface HandlerContext {
  connId: string;
  deviceId: string;
  ownerId: string | null;
  protoVersion: number;
  streamRegistry: StreamRegistry;
  replyCommand(commandId: string, summary?: string): void;
  replyError(commandId: string, errorMessage: string): void;
  broadcastPanel(event: string, data: Record<string, unknown>, binary?: Buffer): void;
  broadcastTyped(type: string, action: string, data: Record<string, unknown>): void;
}

export const ERR_UNKNOWN_COMMAND = 'UNKNOWN_COMMAND';
export const ERR_INTERNAL = 'INTERNAL';
export const ERR_BUSY = 'BUSY';

export class Dispatcher {
  private handlers = new Map<string, CommandHandler>();

  register(handler: CommandHandler): void {
    this.handlers.set(handler.type, handler);
  }

  dispatch(req: Envelope, link: Link, ctx: HandlerContext): void {
    const handler = this.handlers.get(req.type);
    if (!handler) {
      if (req.id) link.emit('order', errorEnvelope(req, ERR_UNKNOWN_COMMAND, `No handler for ${req.type}`));
      log.warn(`No handler: ${req.type}/${req.action ?? ''}`);
      return;
    }

    if (!req.ok && req.error) {
      ctx.replyError(req.id ?? '', req.error.message || 'Error');
      ctx.broadcastTyped(req.type, 'error', {
        error: req.error.message || 'Unknown error',
        originalAction: req.action ?? null,
        ok: false,
      });
      log.warn(`Device error ${req.type}/${req.action ?? ''}: ${req.error.message}`);
      return;
    }

    const fail = (err: unknown): void => {
      const message = errMsg(err);
      log.error(`Handler ${req.type}/${req.action ?? ''} failed: ${message}`);
      ctx.replyError(req.id ?? '', message);
    };

    try {
      const result = handler.handle(req, link, ctx);
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(fail);
      }
    } catch (err) {
      fail(err);
    }
  }

  dispatchEvent(env: Envelope, link: Link, ctx: HandlerContext, ackCb?: (r: unknown) => void): void {
    const onEvent = this.handlers.get(env.type)?.onEvent;
    if (!onEvent) {
      if (ackCb) ackCb({ ok: true });
      return;
    }

    const fail = (err: unknown): void => {
      log.error(`Event ${env.type}/${env.action ?? ''} failed: ${errMsg(err)}`);

      if (ackCb) ackCb({ ok: false });
    };

    try {
      const result = onEvent(env, link, ctx);
      if (result && typeof (result as Promise<void>).then === 'function') {
        (result as Promise<void>).then(() => ackCb?.({ ok: true })).catch(fail);
      } else {
        ackCb?.({ ok: true });
      }
    } catch (err) {
      fail(err);
    }
  }

  hasHandler(type: string): boolean {
    return this.handlers.has(type);
  }
}
