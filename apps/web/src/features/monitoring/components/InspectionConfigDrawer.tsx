import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconX } from '@/components/ui/icons';
import { getInspectionConfigFocusTarget } from './inspectionConfigFocus';
import styles from '../CodexInspectionPage.module.scss';

type InspectionConfigDrawerProps = {
  open: boolean;
  title: string;
  description?: string;
  closeLabel: string;
  /** Target field name passed from an overview card click; the Drawer scrolls to and focuses the input with the same id. */
  focusField?: string | null;
  /** Close callback that already includes unsaved-change confirmation, shared by the overlay, close button, and ESC. */
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
};

const escapeId = (value: string) =>
  typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(value) : value;

// Right-side slide-in configuration container shared by local and server modes. Follows the existing configDrawer styling and supports ESC and overlay-click close.
export function InspectionConfigDrawer({
  open,
  title,
  description,
  closeLabel,
  focusField,
  onClose,
  footer,
  children,
}: InspectionConfigDrawerProps) {
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !focusField) return;
    const frame = window.requestAnimationFrame(() => {
      const root = bodyRef.current;
      if (!root) return;
      const target = root.querySelector<HTMLElement>(`#${escapeId(focusField)}`);
      if (!target) return;
      target.closest('details')?.setAttribute('open', '');
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const focusTarget = getInspectionConfigFocusTarget(target);
      focusTarget?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, focusField]);

  if (!open) return null;

  const drawerContent = (
    <div
      className={styles.configDrawerOverlay}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        className={styles.configDrawer}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className={styles.configDrawerHeader}>
          <div>
            <h2>{title}</h2>
            {description ? <p>{description}</p> : null}
          </div>
          <button
            type="button"
            className={styles.configDrawerClose}
            onClick={onClose}
            aria-label={closeLabel}
          >
            <IconX size={18} />
          </button>
        </header>

        <div className={styles.configDrawerBody} ref={bodyRef}>
          {children}
        </div>

        <footer className={styles.configDrawerFooter}>{footer}</footer>
      </aside>
    </div>
  );

  return typeof document === 'undefined'
    ? drawerContent
    : createPortal(drawerContent, document.body);
}
