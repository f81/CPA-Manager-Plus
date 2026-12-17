import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import {
  IconCheck,
  IconCopy,
  IconEye,
  IconEyeOff,
  IconKey,
  IconRefreshCw,
} from '@/components/ui/icons';
import {
  getUsageServiceErrorCode,
  normalizeUsageServiceBase,
  usageServiceApi,
  type AdminKeyStatus,
} from '@/services/api/usageService';
import { useAuthStore, useNotificationStore } from '@/stores';
import { copyToClipboard } from '@/utils/clipboard';
import styles from './AdminKeySection.module.scss';

const MIN_ADMIN_KEY_LENGTH = 8;
const RANDOM_KEY_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const RANDOM_KEY_LENGTH = 32;

function generateStrongAdminKey(): string {
  const bytes = new Uint8Array(RANDOM_KEY_LENGTH);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = '';
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += RANDOM_KEY_ALPHABET[bytes[i] % RANDOM_KEY_ALPHABET.length];
  }
  return `cpamp_${suffix}`;
}

export interface AdminKeySectionProps {
  panelHostedByUsageService: boolean | null;
  detectedPanelBase: string;
  disableControls?: boolean;
}

export function AdminKeySection({
  panelHostedByUsageService,
  detectedPanelBase,
  disableControls = false,
}: AdminKeySectionProps) {
  const { t } = useTranslation();
  const managementKey = useAuthStore((state) => state.managementKey);
  const updateManagementKey = useAuthStore((state) => state.updateManagementKey);
  const { showNotification } = useNotificationStore();

  const serviceBase = normalizeUsageServiceBase(detectedPanelBase);
  const managementKeyRef = useRef(managementKey);
  useEffect(() => {
    managementKeyRef.current = managementKey;
  }, [managementKey]);

  const [status, setStatus] = useState<AdminKeyStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [currentAdminKey, setCurrentAdminKey] = useState('');
  const [newAdminKey, setNewAdminKey] = useState('');
  const [confirmAdminKey, setConfirmAdminKey] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [savedNewKey, setSavedNewKey] = useState('');
  const [showSavedKey, setShowSavedKey] = useState(false);
  const [copiedSavedKey, setCopiedSavedKey] = useState(false);

  const requestIdRef = useRef(0);

  const loadStatus = useCallback(async () => {
    const authKey = managementKeyRef.current.trim();
    if (panelHostedByUsageService !== true || !serviceBase || !authKey) {
      return;
    }
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setLoadError('');
    try {
      const nextStatus = await usageServiceApi.getAdminKeyStatus(serviceBase, authKey);
      if (requestId !== requestIdRef.current) return;
      setStatus(nextStatus);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      const message = err instanceof Error ? err.message : String(err || 'request failed');
      setLoadError(message);
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [panelHostedByUsageService, serviceBase]);

  useEffect(() => {
    void loadStatus();
    return () => {
      requestIdRef.current += 1;
    };
  }, [loadStatus]);

  if (panelHostedByUsageService !== true) {
    return null;
  }

  const isEnvManaged = status?.managedByEnv === true;
  const inputsDisabled = disableControls || loading || saving || isEnvManaged;

  const formatTimestamp = (ms?: number) => {
    if (!ms || ms <= 0) return '';
    try {
      return new Date(ms).toLocaleString();
    } catch {
      return '';
    }
  };

  const handleGenerateKey = () => {
    const generated = generateStrongAdminKey();
    setNewAdminKey(generated);
    setConfirmAdminKey(generated);
    setShowNew(true);
    setShowConfirm(false);
    setFormError('');
  };

  const handleCopySavedKey = async () => {
    if (!savedNewKey) return;
    const copied = await copyToClipboard(savedNewKey);
    if (copied) {
      setCopiedSavedKey(true);
      showNotification(t('config_management.manager.admin_key_copied'), 'success');
      window.setTimeout(() => setCopiedSavedKey(false), 2000);
    } else {
      showNotification(t('config_management.manager.admin_key_copy_failed'), 'error');
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError('');

    const currentValue = currentAdminKey.trim();
    const nextValue = newAdminKey.trim();
    const confirmValue = confirmAdminKey.trim();

    if (!currentValue) {
      setFormError(t('config_management.manager.admin_key_current_required'));
      return;
    }
    if (!nextValue) {
      setFormError(t('config_management.manager.admin_key_new_required'));
      return;
    }
    if (Array.from(nextValue).length < MIN_ADMIN_KEY_LENGTH) {
      setFormError(
        t('config_management.manager.admin_key_min_length', { min: MIN_ADMIN_KEY_LENGTH })
      );
      return;
    }
    if (nextValue !== confirmValue) {
      setFormError(t('config_management.manager.admin_key_mismatch'));
      return;
    }
    if (nextValue === currentValue) {
      setFormError(t('config_management.manager.admin_key_same_as_current'));
      return;
    }

    const authKey = managementKeyRef.current.trim();
    if (!serviceBase || !authKey) {
      setFormError(t('config_management.manager.service_base_required'));
      return;
    }

    setSaving(true);
    try {
      const result = await usageServiceApi.changeAdminKey(
        serviceBase,
        {
          currentAdminKey: currentValue,
          newAdminKey: nextValue,
        },
        authKey
      );
      const effectiveKey = result.adminKey?.trim() || nextValue;
      updateManagementKey(effectiveKey);
      managementKeyRef.current = effectiveKey;
      setStatus(result.status);
      setCurrentAdminKey('');
      setNewAdminKey('');
      setConfirmAdminKey('');
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
      setSavedNewKey(effectiveKey);
      setShowSavedKey(false);
      setCopiedSavedKey(false);
      showNotification(t('config_management.manager.admin_key_change_success'), 'success');
    } catch (err) {
      const code = getUsageServiceErrorCode(err);
      const message =
        code === 'admin_key_env_managed'
          ? t('usage_service_errors.admin_key_env_managed')
          : code === 'invalid_current_admin_key'
            ? t('usage_service_errors.invalid_current_admin_key')
            : code === 'new_admin_key_too_short'
              ? t('config_management.manager.admin_key_min_length', { min: MIN_ADMIN_KEY_LENGTH })
              : code === 'new_admin_key_unchanged'
                ? t('config_management.manager.admin_key_same_as_current')
                : err instanceof Error
                  ? err.message
                  : t('config_management.manager.admin_key_change_failed');
      setFormError(message);
      showNotification(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const badgeText = isEnvManaged
    ? status?.managedBy === 'file'
      ? t('config_management.manager.admin_key_badge_file')
      : t('config_management.manager.admin_key_badge_env')
    : t('config_management.manager.admin_key_badge_db');

  const rotatedLabel = formatTimestamp(status?.rotatedAtMs);

  return (
    <div id="admin-key" className={styles.section}>
      <div className={styles.header}>
        <div className={styles.headerText}>
          <h3>{t('config_management.manager.admin_key_section_title')}</h3>
          <p>{t('config_management.manager.admin_key_section_hint')}</p>
        </div>
        <div className={styles.headerActions}>
          <span
            className={`${styles.badge} ${
              isEnvManaged ? styles.badgeLocked : styles.badgeManaged
            }`}
          >
            {badgeText}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void loadStatus()}
            disabled={loading || saving}
          >
            <IconRefreshCw size={14} />
            {t('common.refresh')}
          </Button>
        </div>
      </div>

      {loadError ? (
        <div className={styles.errorBanner} role="alert">
          {loadError}
        </div>
      ) : null}

      {isEnvManaged ? (
        <div className={styles.envLockedNotice}>
          {status?.managedBy === 'file'
            ? t('config_management.manager.admin_key_file_managed_hint')
            : t('config_management.manager.admin_key_env_managed_hint')}
        </div>
      ) : (
        <>
          {rotatedLabel ? (
            <div className={styles.metaRow}>
              <span>{t('config_management.manager.admin_key_last_changed')}</span>
              <strong>{rotatedLabel}</strong>
            </div>
          ) : null}

          {savedNewKey ? (
            <div className={styles.successBox} role="status">
              <div className={styles.successHeader}>
                <strong>{t('config_management.manager.admin_key_saved_banner_title')}</strong>
                <p>{t('config_management.manager.admin_key_saved_banner_hint')}</p>
              </div>
              <div className={styles.savedKeyRow}>
                <code className={styles.savedKeyValue}>
                  {showSavedKey ? savedNewKey : '••••••••••••••••••••••••'}
                </code>
                <div className={styles.savedKeyActions}>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowSavedKey((visible) => !visible)}
                  >
                    {showSavedKey ? <IconEyeOff size={14} /> : <IconEye size={14} />}
                    {showSavedKey
                      ? t('config_management.manager.cpa_management_key_hide')
                      : t('config_management.manager.cpa_management_key_reveal')}
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => void handleCopySavedKey()}
                  >
                    {copiedSavedKey ? <IconCheck size={14} /> : <IconCopy size={14} />}
                    {copiedSavedKey ? t('common.copied') : t('common.copy')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSavedNewKey('');
                      setShowSavedKey(false);
                    }}
                  >
                    {t('common.close')}
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.fieldGrid}>
              <Input
                label={t('config_management.manager.admin_key_current_label')}
                name="cpamp-current-admin-key"
                type={showCurrent ? 'text' : 'password'}
                value={currentAdminKey}
                placeholder={t('config_management.manager.admin_key_current_placeholder')}
                onChange={(event) => {
                  setCurrentAdminKey(event.target.value);
                  if (formError) setFormError('');
                }}
                disabled={inputsDisabled}
                autoComplete="current-password"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                rightElement={
                  <button
                    type="button"
                    className={styles.iconButton}
                    onClick={() => setShowCurrent((visible) => !visible)}
                    disabled={inputsDisabled}
                    title={t(
                      showCurrent
                        ? 'config_management.manager.cpa_management_key_hide'
                        : 'config_management.manager.cpa_management_key_reveal'
                    )}
                    aria-label={t(
                      showCurrent
                        ? 'config_management.manager.cpa_management_key_hide'
                        : 'config_management.manager.cpa_management_key_reveal'
                    )}
                  >
                    {showCurrent ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                  </button>
                }
              />

              <Input
                label={t('config_management.manager.admin_key_new_label')}
                name="cpamp-new-admin-key"
                type={showNew ? 'text' : 'password'}
                value={newAdminKey}
                placeholder={t('config_management.manager.admin_key_new_placeholder')}
                onChange={(event) => {
                  setNewAdminKey(event.target.value);
                  if (formError) setFormError('');
                }}
                disabled={inputsDisabled}
                autoComplete="new-password"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                hint={t('config_management.manager.admin_key_new_hint', {
                  min: MIN_ADMIN_KEY_LENGTH,
                })}
                rightElement={
                  <button
                    type="button"
                    className={styles.iconButton}
                    onClick={() => setShowNew((visible) => !visible)}
                    disabled={inputsDisabled}
                    title={t(
                      showNew
                        ? 'config_management.manager.cpa_management_key_hide'
                        : 'config_management.manager.cpa_management_key_reveal'
                    )}
                    aria-label={t(
                      showNew
                        ? 'config_management.manager.cpa_management_key_hide'
                        : 'config_management.manager.cpa_management_key_reveal'
                    )}
                  >
                    {showNew ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                  </button>
                }
              />

              <Input
                label={t('config_management.manager.admin_key_confirm_label')}
                name="cpamp-confirm-admin-key"
                type={showConfirm ? 'text' : 'password'}
                value={confirmAdminKey}
                placeholder={t('config_management.manager.admin_key_confirm_placeholder')}
                onChange={(event) => {
                  setConfirmAdminKey(event.target.value);
                  if (formError) setFormError('');
                }}
                disabled={inputsDisabled}
                autoComplete="new-password"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                rightElement={
                  <button
                    type="button"
                    className={styles.iconButton}
                    onClick={() => setShowConfirm((visible) => !visible)}
                    disabled={inputsDisabled}
                    title={t(
                      showConfirm
                        ? 'config_management.manager.cpa_management_key_hide'
                        : 'config_management.manager.cpa_management_key_reveal'
                    )}
                    aria-label={t(
                      showConfirm
                        ? 'config_management.manager.cpa_management_key_hide'
                        : 'config_management.manager.cpa_management_key_reveal'
                    )}
                  >
                    {showConfirm ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                  </button>
                }
              />
            </div>

            {formError ? (
              <div className={styles.errorBanner} role="alert">
                {formError}
              </div>
            ) : null}

            <div className={styles.actions}>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={saving}
                disabled={inputsDisabled}
              >
                <IconKey size={14} />
                {t('config_management.manager.admin_key_change_button')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleGenerateKey}
                disabled={inputsDisabled}
              >
                {t('config_management.manager.admin_key_generate_button')}
              </Button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
