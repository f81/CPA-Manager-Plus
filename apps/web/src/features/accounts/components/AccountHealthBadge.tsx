/**
 * AccountHealthBadge
 * Displays a consistent "account health" signal across tabs and states. Every presentation surface (list cards, drawer headers, quota tab, inspection suggestions tab)
 * consumes the same component and palette tokens to avoid color drift.
 *
 * Severity mapping:
 *   ok       — key quota windows still have remaining capacity (green)
 *   warning  — low health, not disabled, may need attention (amber)
 *   cooldown — periodic quota cooling down (blue)
 *   critical — quota exhausted / auth invalid (red)
 *   disabled — account disabled (gray)
 *   unknown  — cannot determine (gray)
 */
import type { JSX } from 'react';
import './AccountHealthBadge.module.scss';

export type AccountHealthSeverity =
  | 'ok'
  | 'warning'
  | 'cooldown'
  | 'critical'
  | 'disabled'
  | 'unknown';

interface AccountHealthBadgeProps {
  severity: AccountHealthSeverity;
  /** Short label (e.g. "Available" / "Low quota" / "Weekly cooldown" / "Exhausted" / "Disabled") */
  label: string;
  /** Long description (shown as a tooltip) */
  hint?: string;
  /** Custom className */
  className?: string;
  /** size: 'sm' for lists, 'md' for drawers */
  size?: 'sm' | 'md';
}

const SEVERITY_CLASS: Record<AccountHealthSeverity, string> = {
  ok: 'healthBadgeOk',
  warning: 'healthBadgeWarning',
  cooldown: 'healthBadgeCooldown',
  critical: 'healthBadgeCritical',
  disabled: 'healthBadgeDisabled',
  unknown: 'healthBadgeUnknown',
};

export const AccountHealthBadge = ({
  severity,
  label,
  hint,
  className,
  size = 'md',
}: AccountHealthBadgeProps): JSX.Element => {
  const cls = [
    'healthBadge',
    `healthBadge-${size}`,
    SEVERITY_CLASS[severity],
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <span className={cls} title={hint}>
      <span className="healthBadgeDot" aria-hidden="true" />
      <span className="healthBadgeLabel">{label}</span>
    </span>
  );
};

/**
 * Maps health semantics from different sources to a unified severity.
 * Not coupled to row / listItem directly — callers just provide raw signals.
 */
export const severityFromQuotaStatus = (
  status: string | number | null | undefined,
  disabled?: boolean
): AccountHealthSeverity => {
  if (disabled) return 'disabled';
  const token = String(status ?? '').trim();
  switch (token) {
    case 'available':
      return 'ok';
    case 'warning':
      return 'warning';
    case 'cooldown':
      return 'cooldown';
    case 'exhausted':
      return 'critical';
    default:
      return 'unknown';
  }
};
