/**
 * CopyableText
 * Wrap immutable text that needs copying — long IDs, file names, trace IDs — in this component; clicking copies it.
 *
 * Design goals:
 *   - Visual: monospace, small size, with a copy icon on the left
 *   - Touch: still clickable (button) with haptic feedback
 *   - a11y: button role with an aria-label explaining the copy action
 */
import { useCallback, useState, type JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { IconCopy } from '@/components/ui/icons';
import styles from './CopyableText.module.scss';

interface CopyableTextProps {
  value: string;
  /** Copy fallback; copies value when empty */
  copyValue?: string;
  /** Custom aria-label; defaults to "Copy {value}" when empty */
  ariaLabel?: string;
  /** Whether to show ✓ feedback after copying (default 1.6s) */
  showFeedback?: boolean;
  className?: string;
}

export const CopyableText = ({
  value,
  copyValue,
  ariaLabel,
  showFeedback = true,
  className,
}: CopyableTextProps): JSX.Element => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleClick = useCallback(() => {
    const text = copyValue ?? value;
    if (!text) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(
        () => {
          if (showFeedback) {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
          }
        },
        () => {
          // Fallback to legacy execCommand
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          if (showFeedback) {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
          }
        }
      );
    }
  }, [value, copyValue, showFeedback]);

  return (
    <button
      type="button"
      className={[styles.button, className].filter(Boolean).join(' ')}
      onClick={handleClick}
      aria-label={ariaLabel ?? t('common.copy_value', { defaultValue: 'Copy', value })}
      title={value}
    >
      <span className={styles.text}>{value}</span>
      <span className={styles.icon} aria-hidden="true">
        {copied ? '✓' : <IconCopy size={12} />}
      </span>
    </button>
  );
};
