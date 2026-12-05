import type { CommandHandler } from '../dispatcher.js';
import {
  clearContacts,
  deleteContactByDeviceId,
  insertContact,
  replaceContacts,
  updateContact,
  type ContactInput,
} from '../../../../modules/devices/contact-repository.js';
import { addLog } from '../../../../shared/audit/index.js';
import { log } from '../../../../shared/logger/index.js';

const MAX_CONTACTS = 2000;

function toInput(c: Record<string, unknown>): ContactInput {
  return {
    contactId: c.contactId != null && Number.isFinite(Number(c.contactId)) ? Number(c.contactId) : null,
    ...(c.type != null ? { contactType: Number(c.type) } : {}),
    name: String(c.name ?? ''),
    number: String(c.number ?? ''),
    ...(c.email != null ? { email: String(c.email) } : {}),
    ...(c.photoUri != null ? { photoUri: String(c.photoUri) } : {}),
    numbers: Array.isArray(c.numbers)
      ? (c.numbers as Record<string, unknown>[]).map((n) => ({
          number: String(n?.number ?? ''),
          ...(n?.type != null ? { type: Number(n.type) } : {}),
        }))
      : [],
    emails: Array.isArray(c.emails) ? (c.emails as unknown[]).map((e) => String(e)) : [],
  };
}

export const contacts: CommandHandler = {
  type: 'contacts',
  async handle(req, _link, ctx) {
    const action = req.action;
    const data = req.data ?? {};

    if (action === 'list') {
      const raw = Array.isArray(data.contacts) ? data.contacts : [];
      const totalCount = Number(data.total ?? raw.length);
      const inputs = raw.slice(0, MAX_CONTACTS).map((c) => toInput(c as Record<string, unknown>));
      if (totalCount > MAX_CONTACTS) {
        log.warn(`Contacts from ${ctx.deviceId} truncated to ${MAX_CONTACTS} of ${totalCount}`);
      }
      replaceContacts(ctx.deviceId, inputs);
      addLog('DATA', 'CONTACTS', `Contacts from ${ctx.deviceId} (${inputs.length})`);
      ctx.replyCommand(req.id ?? '', `${inputs.length} contacts`);
      ctx.broadcastTyped('contacts', 'list', { contacts: inputs.map(formatContact) });
      return;
    }

    if (action === 'delete') {
      const ok = data.deleted === true;
      const contactId = Number(data.contactId);
      if (ok) {
        deleteContactByDeviceId(ctx.deviceId, contactId);
        addLog('DATA', 'CONTACTS', `Deleted contact ${contactId} from ${ctx.deviceId}`);
      } else {
        addLog('ERROR', 'CONTACTS', `Failed to delete contact ${contactId} from ${ctx.deviceId}`);
      }
      ctx.replyCommand(req.id ?? '', ok ? 'Contact deleted' : 'Delete failed');
      ctx.broadcastTyped('contacts', 'delete', { contactId, deleted: ok, success: ok });
      return;
    }

    if (action === 'update') {
      const ok = data.updated === true;
      const contactId = Number(data.contactId);
      const nameProvided = 'name' in data;
      const numberProvided = 'number' in data;
      const emailProvided = 'email' in data;
      if (ok) {
        updateContact(ctx.deviceId, contactId, {
          ...(nameProvided ? { name: String(data.name ?? '') } : {}),
          ...(numberProvided ? { number: String(data.number ?? '') } : {}),
          ...(emailProvided ? { email: String(data.email ?? '') } : {}),
        });
        addLog('DATA', 'CONTACTS', `Updated contact ${contactId} on ${ctx.deviceId}`);
      } else {
        addLog('ERROR', 'CONTACTS', `Failed to update contact ${contactId} on ${ctx.deviceId}`);
      }
      ctx.replyCommand(req.id ?? '', ok ? 'Contact updated' : 'Update failed');
      ctx.broadcastTyped('contacts', 'update', {
        contactId,
        updated: ok,
        success: ok,
        ...(nameProvided ? { name: String(data.name ?? '') } : {}),
        ...(numberProvided ? { number: String(data.number ?? '') } : {}),
        ...(emailProvided ? { email: String(data.email ?? '') } : {}),
        nameProvided,
        numberProvided,
        emailProvided,
      });
      return;
    }

    if (action === 'clear') {
      const ok = data.cleared === true;
      const deletedCount = Number(data.deletedCount ?? 0);
      if (ok) {
        clearContacts(ctx.deviceId);
        addLog('COMMAND', 'CONTACTS', `Contacts cleared on ${ctx.deviceId} (${deletedCount} removed)`);
      }
      ctx.replyCommand(req.id ?? '', ok ? `Cleared ${deletedCount} contacts` : 'Clear failed');
      ctx.broadcastTyped('contacts', 'clear', { cleared: ok, deletedCount, success: ok });
      return;
    }

    if (action === 'add') {
      const deviceOk = data.added === true;
      const contactId = Number(data.contactId);

      const idValid = Number.isFinite(contactId) && contactId > 0;
      const acted = deviceOk && idValid;
      if (acted) {
        const name = String(data.name ?? '');
        const number = String(data.number ?? '');
        const email = String(data.email ?? '');
        insertContact(ctx.deviceId, {
          contactId,
          name,
          number,
          ...(email ? { email } : {}),
          numbers: number ? [{ number, type: 2 }] : [],
          emails: email ? [email] : [],
        });
      }
      addLog(acted ? 'DATA' : 'ERROR', 'CONTACTS', `${acted ? 'Added' : 'Failed to add'} contact to ${ctx.deviceId}`);
      ctx.replyCommand(req.id ?? '', acted ? 'Contact added' : 'Add failed');
      ctx.broadcastTyped('contacts', 'add', {
        contactId,
        added: acted,
        success: acted,
        name: String(data.name ?? ''),
        number: String(data.number ?? ''),
        email: String(data.email ?? ''),
      });
      return;
    }
  },
  async onEvent(env, _link, ctx) {
    if (env.action !== 'new') return;
    const data = env.data ?? {};
    const contactId = Number(data.contactId);
    if (!Number.isFinite(contactId) || contactId <= 0) return;
    addLog('DATA', 'CONTACTS', `New contact on ${ctx.deviceId}: ${data.name ?? contactId}`);
    ctx.broadcastTyped('contacts', 'new', {
      contactId,
      name: String(data.name ?? ''),
      photoUri: data.photoUri != null ? String(data.photoUri) : undefined,
    });
  },
};

function formatContact(c: ContactInput): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: c.name,
    number: c.number,
    numbers: c.numbers,
    emails: c.emails,
  };
  if (c.contactId != null) out.contactId = c.contactId;
  if (c.contactType != null) out.type = c.contactType;
  if (c.email != null) out.email = c.email;
  if (c.photoUri != null) out.photoUri = c.photoUri;
  return out;
}
