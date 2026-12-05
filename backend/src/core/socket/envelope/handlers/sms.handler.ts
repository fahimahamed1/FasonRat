import type { CommandHandler } from '../dispatcher.js';
import {
  insertMessage,
  insertMessages,
  deleteLatestSentMessage,
  deleteMessageByDeviceId,
  deleteMessagesByThread,
  markThreadRead,
  resolveThreadId,
  type MessageInput,
} from '../../../../modules/devices/message-repository.js';
import { addLog, addLogBuffered } from '../../../../shared/audit/index.js';
import { toIso } from './_shared.js';
import { rateLimitOk } from '../../../../shared/rate-limit/index.js';
import { log } from '../../../../shared/logger/index.js';

const MAX_SMS = 500;
const SMS_SEND_RATE_MAX = 10;
const SMS_SEND_RATE_WINDOW_MS = 60_000;
const SMS_SEND_HOURLY_MAX = 100;
const SMS_SEND_HOURLY_WINDOW_MS = 3_600_000;

function isValidPhone(phone: string): boolean {
  const trimmed = phone.trim();
  if (!trimmed) return false;
  const digits = trimmed.replace(/[^\d+]/g, '');
  if (digits.length < 3 || digits.length > 20) return false;
  return /^\+?\d+$/.test(digits);
}

function toInput(m: Record<string, unknown>): MessageInput {
  const parsed = new Date(toIso(m.date ?? m.timestamp));
  return {
    address: String(m.address ?? m.sender ?? ''),
    body: String(m.body ?? m.message ?? ''),
    date: Number.isNaN(parsed.getTime()) ? new Date() : parsed,
    type: Number.isFinite(Number(m.type)) ? Number(m.type) : 1,
    read: m.read != null ? String(m.read) : '0',
    ...(m.seen != null ? { seen: String(m.seen) } : {}),
    ...(m.threadId != null ? { threadId: Number(m.threadId) } : {}),
    ...(m.person != null ? { person: String(m.person) } : {}),
    ...(m.protocol != null ? { protocol: String(m.protocol) } : {}),
    ...(m.id != null && Number.isFinite(Number(m.id)) ? { deviceMessageId: Number(m.id) } : {}),
  };
}

function toApi(input: MessageInput, threadId?: number | null): Record<string, unknown> {
  const out: Record<string, unknown> = {
    address: input.address,
    body: input.body,
    date: input.date.toISOString(),
    type: input.type,
    read: input.read,
  };
  if (input.deviceMessageId != null) out.id = input.deviceMessageId;
  if (threadId != null && threadId !== undefined) out.threadId = threadId;
  else if (input.threadId != null) out.threadId = input.threadId;
  if (input.person != null) out.person = input.person;
  if (input.seen != null) out.seen = input.seen;
  if (input.protocol != null) out.protocol = input.protocol;
  return out;
}

export const sms: CommandHandler = {
  type: 'sms',
  async handle(req, _link, ctx) {
    const data = req.data ?? {};

    if (req.action === 'list') {
      const raw = Array.isArray(data.messages) ? data.messages : [];
      const totalCount = Number(data.total ?? raw.length);
      const inputs = raw.slice(0, MAX_SMS).map((m) => toInput(m as Record<string, unknown>));
      if (totalCount > MAX_SMS) {
        log.warn(`SMS list from ${ctx.deviceId} truncated to ${MAX_SMS} of ${totalCount}`);
      }
      insertMessages(ctx.deviceId, inputs);
      const normalized = inputs.map((i) => toApi(i));
      ctx.replyCommand(req.id ?? '', `${normalized.length} messages`);
      ctx.broadcastTyped('sms', 'list', { messages: normalized });
      return;
    }

    if (req.action === 'send') {
      const phone = String(data.phone ?? data.to ?? '');
      const message = String(data.message ?? data.body ?? '');

      const accepted = data.sent === true;

      if (phone && !isValidPhone(phone)) {
        log.warn(`SMS send reply from ${ctx.deviceId} has invalid phone "${phone}"`);
        ctx.replyCommand(req.id ?? '', 'SMS sent (invalid phone not stored)');
        return;
      }

      if (phone && accepted) {
        const minuteOk = rateLimitOk(`sms-send:${ctx.deviceId}`, SMS_SEND_RATE_MAX, SMS_SEND_RATE_WINDOW_MS);
        const hourlyOk = rateLimitOk(`sms-send-hourly:${ctx.deviceId}`, SMS_SEND_HOURLY_MAX, SMS_SEND_HOURLY_WINDOW_MS);
        if (!minuteOk || !hourlyOk) {
          addLog('WARN', 'SMS', `SMS send rate-limited for ${ctx.deviceId}`);
          ctx.broadcastTyped('sms', 'error', {
            action: 'send',
            originalAction: 'send',
            phone,
            message,
            error: 'SMS send rate-limited on server (too many sends)',
            ok: false,
          });
          ctx.replyCommand(req.id ?? '', 'SMS send rate-limited');
          return;
        }

        const threadId = resolveThreadId(ctx.deviceId, phone);
        const input = toInput({
          address: phone,
          body: message,
          date: new Date().toISOString(),
          type: 2,
          read: '1',
          seen: '1',
        });
        insertMessage(ctx.deviceId, input);
        addLog('COMMAND', 'SMS', `SMS sent from ${ctx.deviceId} to ${phone}`);
        ctx.broadcastTyped('sms', 'sent', {
          phone,
          message,
          date: input.date.toISOString(),
          threadId,
          success: true,
        });
      } else if (!accepted) {
        ctx.broadcastTyped('sms', 'error', {
          action: 'send',
          originalAction: 'send',
          phone,
          message,
          error: 'SMS rejected by device',
          ok: false,
        });
      }
      ctx.replyCommand(req.id ?? '', accepted ? 'SMS sent' : 'SMS send rejected');
      return;
    }

    if (req.action === 'delete') {
      const ok = data.deleted === true;
      const threadId = data.threadId != null ? Number(data.threadId) : undefined;
      const messageId = data.messageId != null ? Number(data.messageId) : undefined;
      if (ok) {
        if (threadId != null && threadId >= 0) deleteMessagesByThread(ctx.deviceId, threadId);
        else if (messageId != null) deleteMessageByDeviceId(ctx.deviceId, messageId);
        addLog(
          'COMMAND',
          'SMS',
          `SMS deleted from ${ctx.deviceId} (threadId=${threadId ?? 'n/a'} messageId=${messageId ?? 'n/a'})`,
        );
      }
      ctx.replyCommand(req.id ?? '', ok ? 'SMS deleted' : 'Delete failed');
      ctx.broadcastTyped('sms', 'delete', {
        ...(threadId != null ? { threadId } : {}),
        ...(messageId != null ? { messageId } : {}),
        deleted: ok,
        success: ok,
      });
      return;
    }

    if (req.action === 'mark_read') {
      const ok = data.marked === true;
      const threadId = Number(data.threadId);
      if (ok && Number.isFinite(threadId) && threadId >= 0) {
        markThreadRead(ctx.deviceId, threadId);
        addLog('COMMAND', 'SMS', `SMS marked read on ${ctx.deviceId} (threadId=${threadId})`);
      }
      ctx.replyCommand(req.id ?? '', ok ? 'Marked as read' : 'Mark read failed');
      ctx.broadcastTyped('sms', 'mark_read', { threadId, success: ok });
      return;
    }
  },
  async onEvent(env, _link, ctx) {
    if (env.action === 'received') {
      const data = env.data ?? {};
      const sender = String(data.sender ?? data.address ?? 'unknown');
      const body = String(data.body ?? data.message ?? '');

      const parsed = new Date(toIso(data.timestamp ?? data.date));
      const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

      const threadId = resolveThreadId(ctx.deviceId, sender);
      const input = toInput({
        address: sender,
        body,
        date: date.toISOString(),
        type: 1,
        read: '0',
        seen: '0',
      });
      if (threadId != null) input.threadId = threadId;
      const inserted = insertMessage(ctx.deviceId, input);
      if (inserted) {
        addLogBuffered('DATA', 'SMS', `Incoming SMS from ${sender}`, JSON.stringify({ body: body.slice(0, 80) }));
      }
      ctx.broadcastTyped('sms', 'received', { sender, body, date: date.toISOString(), threadId });
      return;
    }

    if (env.action === 'send_result') {
      const data = env.data ?? {};
      const phone = String(data.phone ?? '');
      const message = String(data.message ?? '');

      const sent = data.sent === true;
      if (sent) {
        return;
      }
      const reason = String(data.reason ?? 'SEND_FAILED');
      const removed = deleteLatestSentMessage(ctx.deviceId, phone, message);
      addLog('ERROR', 'SMS', `SMS send to ${phone} failed on ${ctx.deviceId}: ${reason}`);
      ctx.broadcastTyped('sms', 'error', {
        action: 'send_result',
        originalAction: 'send',
        phone,
        message,
        reason,
        error: `SMS send failed: ${reason}`,
        removed,
        ok: false,
      });
      return;
    }
  },
};
