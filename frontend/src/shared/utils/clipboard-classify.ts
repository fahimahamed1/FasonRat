export type ClipboardContentType =
  'url' | 'email' | 'phone' | 'ip' | 'json' | 'password' | 'credit_card' | 'crypto_address' | 'code' | 'text';

export interface ClipboardClassification {
  type: ClipboardContentType;
  label: string;

  sensitive: boolean;

  previewSafe: boolean;
}

const CLASSIFICATION_META: Record<ClipboardContentType, Omit<ClipboardClassification, 'type'>> = {
  url: { label: 'URL', sensitive: false, previewSafe: true },
  email: { label: 'Email', sensitive: false, previewSafe: true },
  phone: { label: 'Phone', sensitive: false, previewSafe: true },
  ip: { label: 'IP', sensitive: false, previewSafe: true },
  json: { label: 'JSON', sensitive: false, previewSafe: false },
  password: { label: 'Password', sensitive: true, previewSafe: false },
  credit_card: { label: 'Card', sensitive: true, previewSafe: false },
  crypto_address: { label: 'Crypto', sensitive: false, previewSafe: true },
  code: { label: 'Code', sensitive: false, previewSafe: false },
  text: { label: 'Text', sensitive: false, previewSafe: true },
};

const RE_URL = /^https?:\/\/[^\s<>"']{4,}$/i;
const RE_URL_BARE = /^www\.[a-z0-9][a-z0-9.-]*\.[a-z]{2,}[^\s]*$/i;
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RE_PHONE = /^\+?[\d][\d\s\-()]{6,}$/;
const RE_IP = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const RE_CREDIT_CARD = /^\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}$/;

const RE_BTC_LEGACY = /^1[a-km-zA-HJ-NP-Z1-9]{25,34}$/;
const RE_BTC_BECH32 = /^bc1[a-z0-9]{20,87}$/i;
const RE_ETH = /^0x[a-fA-F0-9]{40}$/;
const RE_SOL = /^[1-9A-HJ-NP-Za-km-z]{43,44}$/;

function looksLikePassword(s: string): boolean {
  if (s.length < 8 || s.length > 128) return false;
  if (/\s/.test(s)) return false;
  let classes = 0;
  if (/[a-z]/.test(s)) classes++;
  if (/[A-Z]/.test(s)) classes++;
  if (/\d/.test(s)) classes++;
  if (/[^a-zA-Z0-9]/.test(s)) classes++;

  return classes >= 3;
}

function looksLikeJson(s: string): boolean {
  const trimmed = s.trim();
  if (trimmed.length < 2) return false;
  const first = trimmed[0];
  const last = trimmed[trimmed.length - 1];
  if (!((first === '{' && last === '}') || (first === '[' && last === ']'))) return false;
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
}

function looksLikeCode(s: string): boolean {
  const lines = s.split('\n');
  if (lines.length < 2) return false;

  const codeTokens =
    /\b(function|def|class|import|const|let|var|return|if|else|for|while|public|private|void|int|string)\b/;
  const hasCodeToken = codeTokens.test(s);
  const hasSemicolons = (s.match(/;/g) || []).length >= 2;
  const hasBraces = /[{;}]/.test(s);
  return hasCodeToken && (hasSemicolons || hasBraces);
}

export function classifyClipboard(text: string): ClipboardClassification {
  const s = (text || '').trim();
  if (!s) return { type: 'text', ...CLASSIFICATION_META.text };

  if (RE_URL.test(s) || RE_URL_BARE.test(s)) {
    return { type: 'url', ...CLASSIFICATION_META.url };
  }

  if (RE_EMAIL.test(s)) {
    return { type: 'email', ...CLASSIFICATION_META.email };
  }

  if (RE_CREDIT_CARD.test(s.replace(/\s/g, ''))) {
    return { type: 'credit_card', ...CLASSIFICATION_META.credit_card };
  }

  if (RE_IP.test(s)) {
    return { type: 'ip', ...CLASSIFICATION_META.ip };
  }

  if (RE_PHONE.test(s) && /\d/.test(s) && s.replace(/\D/g, '').length >= 7) {
    return { type: 'phone', ...CLASSIFICATION_META.phone };
  }

  if (RE_BTC_LEGACY.test(s) || RE_BTC_BECH32.test(s) || RE_ETH.test(s) || RE_SOL.test(s)) {
    return { type: 'crypto_address', ...CLASSIFICATION_META.crypto_address };
  }

  if (looksLikeJson(s)) {
    return { type: 'json', ...CLASSIFICATION_META.json };
  }

  if (looksLikePassword(s)) {
    return { type: 'password', ...CLASSIFICATION_META.password };
  }

  if (looksLikeCode(s)) {
    return { type: 'code', ...CLASSIFICATION_META.code };
  }

  return { type: 'text', ...CLASSIFICATION_META.text };
}

export function maskSensitive(text: string): string {
  const len = Math.min(text.length, 40);
  return '\u2022'.repeat(len);
}

export function extractUrl(text: string): string | null {
  const s = (text || '').trim();
  if (RE_URL.test(s)) return s;
  if (RE_URL_BARE.test(s)) return `https://${s}`;

  const match = s.match(/https?:\/\/[^\s<>"']{4,}/i);
  return match ? match[0] : null;
}

export function maskCreditCard(text: string): string {
  const digits = text.replace(/\D/g, '');
  if (digits.length < 8) return text;
  const first4 = digits.slice(0, 4);
  const last4 = digits.slice(-4);
  const middleLen = digits.length - 8;
  const middle = '\u2022'.repeat(Math.min(middleLen, 8));
  return `${first4} ${middle} ${last4}`;
}
