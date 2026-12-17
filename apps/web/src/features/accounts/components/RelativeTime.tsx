/**
 * RelativeTime
 * Unified time display — converges short/long/relative time formats across drawers, cards, and lists into one contract.
 *
 * Modes:
 *   - absolute: absolute only (e.g. 2026-07-08 13:41)
 *   - relative: relative only (e.g. +4h)
 *   - both:     show both (e.g. 2026-07-08 13:41 · +4h)
 *
 * Does not depend on i18n; callers pass a locale or preformatted string, keeping the component pure and easy to test.
 */
import { useEffect, useState, type JSX } from 'react';

export type RelativeTimeMode = 'absolute' | 'relative' | 'both';

interface RelativeTimeProps {
  /** Timestamp (ms); shows fallback when empty */
  timestamp: number | null | undefined;
  /** Display mode, defaults to both */
  mode?: RelativeTimeMode;
  /** Locale for absolute time formatting, defaults to en-US */
  locale?: string;
  /** Fallback text for empty values */
  fallback?: string;
  /** Custom formatter; falls back to default Intl formatting when omitted */
  formatAbsolute?: (ts: number, locale: string) => string;
}

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

const defaultFormatAbsolute = (ts: number, locale: string): string => {
  try {
    return new Intl.DateTimeFormat(locale || 'en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString();
  }
};

const formatRelative = (diffMs: number): string => {
  const abs = Math.abs(diffMs);
  const sign = diffMs < 0 ? '-' : '+';
  if (abs < MINUTE) return `${sign}now`;
  if (abs < HOUR) return `${sign}${Math.round(abs / MINUTE)}m`;
  if (abs < DAY) return `${sign}${Math.round(abs / HOUR)}h`;
  if (abs < WEEK) return `${sign}${Math.round(abs / DAY)}d`;
  return `${sign}${Math.round(abs / WEEK)}w`;
};

export const RelativeTime = ({
  timestamp,
  mode = 'both',
  locale = 'en-US',
  fallback = '-',
  formatAbsolute = defaultFormatAbsolute,
}: RelativeTimeProps): JSX.Element => {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    return () => clearTimeout(timer);
  }, [timestamp]);

  if (timestamp === null || timestamp === undefined || !Number.isFinite(timestamp)) {
    return <>{fallback}</>;
  }
  const absolute = formatAbsolute(timestamp, locale);
  const relative = nowMs === null ? null : formatRelative(timestamp - nowMs);

  if (mode === 'absolute') return <>{absolute}</>;
  if (mode === 'relative') return <>{relative ?? fallback}</>;
  if (relative === null) return <>{absolute}</>;
  return <>{`${absolute} · ${relative}`}</>;
};
