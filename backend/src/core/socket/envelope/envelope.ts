export const ENVELOPE_VERSION = 1;

export interface Envelope {
  v?: number;
  id?: string;
  type: string;
  action?: string;
  ok?: boolean;
  error?: { code: string; message: string };
  data?: Record<string, unknown>;
}

export function parseEnvelope(json: string): Envelope {
  const obj = JSON.parse(json) as Record<string, unknown>;
  const version = typeof obj.v === 'number' ? obj.v : 1;
  if (version > ENVELOPE_VERSION) {
    throw new Error(`Unsupported envelope version: ${version}`);
  }

  const type = typeof obj.type === 'string' ? obj.type : '';
  if (!type) throw new Error('Envelope missing type');

  const id = typeof obj.id === 'string' && obj.id.length > 0 ? obj.id : undefined;
  const action = typeof obj.action === 'string' && obj.action.length > 0 ? obj.action : undefined;
  const ok = typeof obj.ok === 'boolean' ? obj.ok : true;

  let errorCode: string | undefined;
  let errorMessage: string | undefined;
  const errObj = obj.error as Record<string, unknown> | undefined;
  if (errObj && typeof errObj === 'object') {
    errorCode = typeof errObj.code === 'string' ? errObj.code : 'ERROR';
    errorMessage = typeof errObj.message === 'string' ? errObj.message : '';
  } else if (!ok) {
    errorCode = 'ERROR';
    errorMessage = typeof obj.message === 'string' ? obj.message : '';
  }

  const data = (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data) ? obj.data : {}) as Record<
    string,
    unknown
  >;

  return {
    v: ENVELOPE_VERSION,
    id,
    type,
    action,
    ok,
    error: errorCode ? { code: errorCode, message: errorMessage ?? '' } : undefined,
    data,
  };
}

export function replyEnvelope(req: Envelope, data: Record<string, unknown> = {}): Envelope {
  return { v: ENVELOPE_VERSION, id: req.id, type: req.type, action: req.action, ok: true, data };
}

export function errorEnvelope(req: Envelope, code: string, message: string, data?: Record<string, unknown>): Envelope {
  return {
    v: ENVELOPE_VERSION,
    id: req.id,
    type: req.type,
    action: req.action,
    ok: false,
    error: { code, message },
    data,
  };
}

export function orderEnvelope(
  id: string,
  type: string,
  action: string | undefined,
  data: Record<string, unknown> = {},
): Envelope {
  return { v: ENVELOPE_VERSION, id, type, action, ok: true, data };
}

export function envelopeToWire(env: Envelope): Record<string, unknown> {
  const obj: Record<string, unknown> = { v: ENVELOPE_VERSION };
  if (env.id && env.id.length > 0) obj.id = env.id;
  obj.type = env.type;
  if (env.action && env.action.length > 0) obj.action = env.action;
  if (env.ok === false) {
    obj.ok = false;
    obj.error = { code: env.error?.code ?? 'ERROR', message: env.error?.message ?? '' };
  }
  if (env.data && Object.keys(env.data).length > 0) obj.data = env.data;
  return obj;
}

export function serializeEnvelope(env: Envelope): string {
  return JSON.stringify(envelopeToWire(env));
}
