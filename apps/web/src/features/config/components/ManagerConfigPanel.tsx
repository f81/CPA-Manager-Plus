import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { IconEye, IconEyeOff, IconX } from '@/components/ui/icons';
import { AccountProcessingPolicySection } from './AccountProcessingPolicySection';
import { AdminKeySection } from './AdminKeySection';
import styles from '../ConfigPage.module.scss';

type ManagerConfigPanelProps = {
  managerLoading: boolean;
  managerSaving: boolean;
  panelHostedByUsageService: boolean | null;
  detectedPanelBase: string;
  managerRuntimeModeLabel: string;
  managerHasBoundCPAManagementKey: boolean;
  /** The environment declares the CPA connection and the collector tuning. */
  managerManagedByEnv: boolean;
  managerCPABaseInput: string;
  managerCPAManagementKeyInput: string;
  managerCPAManagementKeyVisible: boolean;
  managerBoundCPABase: string;
  disableControls: boolean;
  canConfigureRequestMonitoring: boolean;
  managerRequestMonitoringEnabled: boolean;
  managerCollectorMode: string;
  managerCollectorModeOptions: Array<{ value: string; label: string }>;
  managerPollIntervalMs: string;
  managerBatchSize: string;
  managerQueryLimit: string;
  managerRetentionSeconds: number;
  managerConfigSourceLabel: string;
  managerUsageStatisticsEnabled: boolean;
  onRefresh: () => void;
  onRequestMonitoringChange: (value: boolean) => void;
  onCPABaseInputChange: (value: string) => void;
  onCPAManagementKeyInputChange: (value: string) => void;
  onCPAManagementKeyClear: () => void;
  onCPAManagementKeyVisibilityToggle: () => void;
  onCollectorModeChange: (value: string) => void;
  onPollIntervalMsChange: (value: string) => void;
  onBatchSizeChange: (value: string) => void;
  onQueryLimitChange: (value: string) => void;
};

export function ManagerConfigPanel({
  managerLoading,
  managerSaving,
  panelHostedByUsageService,
  detectedPanelBase,
  managerRuntimeModeLabel,
  managerHasBoundCPAManagementKey,
  managerManagedByEnv,
  managerCPABaseInput,
  managerCPAManagementKeyInput,
  managerCPAManagementKeyVisible,
  managerBoundCPABase,
  disableControls,
  canConfigureRequestMonitoring,
  managerRequestMonitoringEnabled,
  managerCollectorMode,
  managerCollectorModeOptions,
  managerPollIntervalMs,
  managerBatchSize,
  managerQueryLimit,
  managerRetentionSeconds,
  managerConfigSourceLabel,
  managerUsageStatisticsEnabled,
  onRefresh,
  onRequestMonitoringChange,
  onCPABaseInputChange,
  onCPAManagementKeyInputChange,
  onCPAManagementKeyClear,
  onCPAManagementKeyVisibilityToggle,
  onCollectorModeChange,
  onPollIntervalMsChange,
  onBatchSizeChange,
  onQueryLimitChange,
}: ManagerConfigPanelProps) {
  const { t } = useTranslation();
  const connectionInputDisabled =
    disableControls || managerLoading || managerSaving || panelHostedByUsageService !== true;
  const collectorSettingsVisible = managerRequestMonitoringEnabled && canConfigureRequestMonitoring;
  const collectorInputDisabled = disableControls || managerLoading;
  const collectorModeLabel =
    managerCollectorModeOptions.find((option) => option.value === managerCollectorMode)?.label ??
    managerCollectorMode;

  return (
    <div className={styles.managerConfigPanel}>
      <div className={styles.managerConfigHeader}>
        <div>
          <h2>{t('config_management.manager.title')}</h2>
          <p>{t('config_management.manager.boundary_hint')}</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={onRefresh}
          loading={managerLoading}
          disabled={managerSaving}
        >
          {t('common.refresh')}
        </Button>
      </div>

      <section className={styles.managerSection}>
        <div className={styles.managerSectionHeader}>
          <div>
            <h3>{t('config_management.manager.runtime_title')}</h3>
            <p>
              {panelHostedByUsageService === true
                ? t('config_management.manager.runtime_embedded_hint')
                : t('config_management.manager.runtime_external_hint')}
            </p>
          </div>
          <span className={styles.managerRuntimeBadge}>{managerRuntimeModeLabel}</span>
        </div>

        <div className={styles.managerReadonlyGrid}>
          <div>
            <span>{t('config_management.manager.service_base')}</span>
            <strong>{detectedPanelBase}</strong>
          </div>
        </div>
      </section>

      {panelHostedByUsageService === true ? (
        <section className={styles.managerSection}>
          <AdminKeySection
            panelHostedByUsageService={panelHostedByUsageService}
            detectedPanelBase={detectedPanelBase}
            disableControls={disableControls}
          />
        </section>
      ) : null}

      <section className={styles.managerSection}>
        <div className={styles.managerSectionHeader}>
          <div>
            <h3>{t('config_management.manager.cpa_connection_section_title')}</h3>
            <p>
              {managerManagedByEnv
                ? t('config_management.manager.cpa_connection_env_managed_hint')
                : t('config_management.manager.cpa_connection_section_hint')}
            </p>
          </div>
          <span
            className={`${styles.managerKeyBindingBadge} ${
              managerManagedByEnv || managerHasBoundCPAManagementKey
                ? styles.managerKeyBindingBadgeBound
                : styles.managerKeyBindingBadgeUnbound
            }`}
          >
            {managerManagedByEnv
              ? t('config_management.manager.managed_by_env_badge')
              : managerHasBoundCPAManagementKey
                ? t('config_management.manager.cpa_management_key_binding_bound')
                : t('config_management.manager.cpa_management_key_binding_unbound')}
          </span>
        </div>
        {managerManagedByEnv ? (
          <div className={styles.managerReadonlyGrid}>
            <div>
              <span>{t('config_management.manager.cpa_base_url_label')}</span>
              <strong>{managerBoundCPABase || t('config_management.manager.not_bound')}</strong>
            </div>
          </div>
        ) : (
          <>
            <div className={styles.managerConnectionGrid}>
              <Input
                label={t('config_management.manager.cpa_base_url_label')}
                value={managerCPABaseInput}
                placeholder={t('config_management.manager.cpa_base_url_placeholder')}
                onChange={(event) => onCPABaseInputChange(event.target.value)}
                disabled={connectionInputDisabled}
                hint={t('config_management.manager.cpa_base_url_hint', {
                  boundBase: managerBoundCPABase || t('config_management.manager.not_bound'),
                })}
              />
              <Input
                label={t('config_management.manager.cpa_management_key_label')}
                name="manager-cpa-management-key-rotation"
                type={managerCPAManagementKeyVisible ? 'text' : 'password'}
                value={managerCPAManagementKeyInput}
                placeholder={t('config_management.manager.cpa_management_key_placeholder')}
                onChange={(event) => onCPAManagementKeyInputChange(event.target.value)}
                disabled={connectionInputDisabled}
                autoComplete="new-password"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                className={styles.managerCpaKeyInput}
                hint={t('config_management.manager.cpa_management_key_section_hint')}
                rightElement={
                  <div className={styles.managerKeyInputActions}>
                    <button
                      type="button"
                      className={styles.managerKeyIconButton}
                      onClick={onCPAManagementKeyVisibilityToggle}
                      disabled={connectionInputDisabled}
                      title={t(
                        managerCPAManagementKeyVisible
                          ? 'config_management.manager.cpa_management_key_hide'
                          : 'config_management.manager.cpa_management_key_reveal'
                      )}
                      aria-label={t(
                        managerCPAManagementKeyVisible
                          ? 'config_management.manager.cpa_management_key_hide'
                          : 'config_management.manager.cpa_management_key_reveal'
                      )}
                    >
                      {managerCPAManagementKeyVisible ? (
                        <IconEyeOff size={16} />
                      ) : (
                        <IconEye size={16} />
                      )}
                    </button>
                    <button
                      type="button"
                      className={styles.managerKeyIconButton}
                      onClick={onCPAManagementKeyClear}
                      disabled={connectionInputDisabled || !managerCPAManagementKeyInput}
                      title={t('config_management.manager.cpa_management_key_clear')}
                      aria-label={t('config_management.manager.cpa_management_key_clear')}
                    >
                      <IconX size={16} />
                    </button>
                  </div>
                }
              />
            </div>
            <div className={styles.managerConnectionRiskNote}>
              {t('config_management.manager.cpa_connection_risk_inline')}
            </div>
            {managerSaving && managerCPAManagementKeyInput.trim() ? (
              <div className={styles.managerKeySavingHint}>
                {t('config_management.manager.cpa_management_key_saving')}
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className={styles.managerSection}>
        <div className={styles.managerSectionHeader}>
          <div>
            <h3>{t('config_management.manager.request_monitoring_title')}</h3>
            <p>{t('config_management.manager.request_monitoring_hint')}</p>
            {managerManagedByEnv && collectorSettingsVisible ? (
              <p>{t('config_management.manager.collector_env_managed_hint')}</p>
            ) : null}
          </div>
          <ToggleSwitch
            label={t('config_management.manager.request_monitoring_enabled')}
            labelPosition="left"
            checked={managerRequestMonitoringEnabled}
            onChange={onRequestMonitoringChange}
            disabled={disableControls || managerLoading || !canConfigureRequestMonitoring}
          />
        </div>

        {!canConfigureRequestMonitoring ? (
          <div className={styles.managerDependencyNote}>
            {t('config_management.manager.request_monitoring_dependency')}
          </div>
        ) : null}

        <div className={styles.managerQueueNote}>
          {t('config_management.manager.request_monitoring_queue_note')}
        </div>

        {collectorSettingsVisible && managerManagedByEnv ? (
          <div className={styles.managerMetaGrid}>
            <div>
              <span>{t('config_management.manager.collector_mode')}</span>
              <strong>{collectorModeLabel}</strong>
            </div>
            <div>
              <span>{t('config_management.manager.poll_interval_ms')}</span>
              <strong>{managerPollIntervalMs}</strong>
            </div>
            <div>
              <span>{t('config_management.manager.batch_size')}</span>
              <strong>{managerBatchSize}</strong>
            </div>
            <div>
              <span>{t('config_management.manager.query_limit')}</span>
              <strong>{managerQueryLimit}</strong>
            </div>
          </div>
        ) : null}

        {collectorSettingsVisible && !managerManagedByEnv ? (
          <div className={styles.managerConfigGrid}>
            <div className={styles.managerField}>
              <span className={styles.managerFieldLabel}>
                {t('config_management.manager.collector_mode')}
              </span>
              <Select
                value={managerCollectorMode}
                options={managerCollectorModeOptions}
                triggerClassName={styles.managerSelectTrigger}
                onChange={onCollectorModeChange}
                disabled={collectorInputDisabled}
                ariaLabel={t('config_management.manager.collector_mode')}
              />
            </div>
            <Input
              label={t('config_management.manager.poll_interval_ms')}
              type="number"
              min="1"
              placeholder="500"
              value={managerPollIntervalMs}
              onChange={(event) => onPollIntervalMsChange(event.target.value)}
              disabled={collectorInputDisabled}
              hint={t('config_management.manager.poll_interval_hint', {
                seconds: managerRetentionSeconds,
              })}
            />
            <Input
              label={t('config_management.manager.batch_size')}
              type="number"
              min="1"
              placeholder="100"
              value={managerBatchSize}
              onChange={(event) => onBatchSizeChange(event.target.value)}
              disabled={collectorInputDisabled}
            />
            <Input
              label={t('config_management.manager.query_limit')}
              type="number"
              min="1"
              placeholder="50000"
              value={managerQueryLimit}
              onChange={(event) => onQueryLimitChange(event.target.value)}
              disabled={collectorInputDisabled}
            />
          </div>
        ) : null}
      </section>

      <section className={styles.managerSection}>
        <AccountProcessingPolicySection />
      </section>

      <div className={styles.managerMetaGrid}>
        <div>
          <span>{t('config_management.manager.config_source')}</span>
          <strong>{managerConfigSourceLabel}</strong>
        </div>
        <div>
          <span>{t('config_management.manager.cpa_usage_enabled')}</span>
          <strong>
            {managerUsageStatisticsEnabled ? t('common.enabled') : t('common.disabled')}
          </strong>
        </div>
        <div>
          <span>{t('config_management.manager.cpa_retention')}</span>
          <strong>
            {t('config_management.manager.cpa_retention_value', {
              seconds: managerRetentionSeconds,
            })}
          </strong>
        </div>
      </div>
    </div>
  );
}
