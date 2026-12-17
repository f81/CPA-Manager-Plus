import { parseTimestamp } from './timestamp';

/**
 * Formatting utility functions
 * Migrated from src/utils/string.js in the original project
 */

const resolveDefaultLocale = (): string | undefined => {
  const fromDocument =
    typeof document !== 'undefined' ? document.documentElement?.lang?.trim() : '';
  if (fromDocument) return fromDocument;
  const fromNavigator = typeof navigator !== 'undefined' ? navigator.language?.trim() : '';
  return fromNavigator || undefined;
};

/**
 * Mask the middle of an API key, keeping only the first and last two characters
 */
export function maskApiKey(key: string): string {
  const trimmed = String(key || '').trim();
  if (!trimmed) {
    return '';
  }

  const MASKED_LENGTH = 10;
  const visibleChars = trimmed.length < 4 ? 1 : 2;
  const start = trimmed.slice(0, visibleChars);
  const end = trimmed.slice(-visibleChars);
  const maskedLength = Math.max(MASKED_LENGTH - visibleChars * 2, 1);
  const masked = '*'.repeat(maskedLength);

  return `${start}${masked}${end}`;
}

const API_KEY_MASK_REGEX =
  /(sk-proj-[A-Za-z0-9-_]{6,}|sk-ant-[A-Za-z0-9-_]{6,}|sk-[A-Za-z0-9-_]{6,}|sess-[A-Za-z0-9-_]{6,}|ghp_[A-Za-z0-9]{6,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z-_]{8,}|hf_[A-Za-z0-9]{6,}|pk_[A-Za-z0-9]{6,}|rk_[A-Za-z0-9]{6,})/g;
const AUTHORIZATION_MASK_REGEX = /\b(authorization\s*[:=]\s*)(?:bearer\s+)?[^\s,"'{}]+/gi;
const BEARER_MASK_REGEX = /\bbearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const TOKEN_FIELD_MASK_REGEX =
  /\b(access_token|refresh_token|id_token)\b(\s*["']?\s*[:=]\s*["']?)[^"',\s&}]+/gi;
const API_KEY_FIELD_MASK_REGEX =
  /\b(api[-_ ]?key|x-api-key)\b(\s*["']?\s*[:=]\s*["']?)[^"',\s&}]+/gi;
const COOKIE_JSON_FIELD_MASK_REGEX = /("?(?:cookie|set-cookie)"?\s*:\s*")[^"]*(")/gi;
const COOKIE_MASK_REGEX = /\b(cookie|set-cookie)\s*:\s*[^,\r\n"}]+/gi;

/**
 * Replace API key fragments in text with masked versions
 */
export function maskSensitiveText(value: string): string {
  const trimmed = String(value || '').trim();
  if (!trimmed) {
    return '';
  }

  return trimmed
    .replace(AUTHORIZATION_MASK_REGEX, '$1[redacted]')
    .replace(BEARER_MASK_REGEX, 'Bearer [redacted]')
    .replace(TOKEN_FIELD_MASK_REGEX, '$1$2[redacted]')
    .replace(API_KEY_FIELD_MASK_REGEX, '$1$2[redacted]')
    .replace(API_KEY_MASK_REGEX, (match) => maskApiKey(match))
    .replace(COOKIE_JSON_FIELD_MASK_REGEX, '$1[redacted]$2')
    .replace(COOKIE_MASK_REGEX, '$1: [redacted]');
}

/**
 * Format a file size
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';

  const units = ['B', 'KB', 'MB', 'GB'];
  const k = 1024;
  const i = Math.floor(Math.log(bytes) / Math.log(k));

  return `${(bytes / Math.pow(k, i)).toFixed(2)} ${units[i]}`;
}

/**
 * Format a date and time
 */
export function formatDateTime(date: string | Date, locale?: string): string {
  const d = typeof date === 'string' ? parseTimestamp(date) ?? new Date(date) : date;

  if (isNaN(d.getTime())) {
    return 'Invalid Date';
  }

  const resolvedLocale = locale?.trim() || resolveDefaultLocale();
  return d.toLocaleString(resolvedLocale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/**
 * Format a Unix timestamp (seconds/milliseconds/microseconds/nanoseconds) as a local time string
 */
export function formatUnixTimestamp(value: unknown, locale?: string): string {
  if (value === null || value === undefined || value === '') return '';

  const asNumber = typeof value === 'number' ? value : Number(value);
  const date = (() => {
    if (!Number.isFinite(asNumber) || Number.isNaN(asNumber)) {
      return parseTimestamp(value) ?? new Date(String(value));
    }

    const abs = Math.abs(asNumber);

    // Seconds: typically 10 digits (~1e9)
    if (abs < 1e11) return new Date(asNumber * 1000);

    // Milliseconds: typically 13 digits (~1e12)
    if (abs < 1e14) return new Date(asNumber);

    // Microseconds: typically 16 digits (~1e15)
    if (abs < 1e17) return new Date(Math.round(asNumber / 1000));

    // Nanoseconds: typically 19 digits (~1e18)
    return new Date(Math.round(asNumber / 1e6));
  })();

  if (Number.isNaN(date.getTime())) return '';
  return locale ? date.toLocaleString(locale) : date.toLocaleString();
}

/**
 * Format a number (adds thousands separators)
 */
export function formatNumber(num: number, locale?: string): string {
  const resolvedLocale = locale?.trim() || resolveDefaultLocale();
  return num.toLocaleString(resolvedLocale);
}

/**
 * Truncate long text
 */
export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  return text.slice(0, maxLength) + '...';
}
