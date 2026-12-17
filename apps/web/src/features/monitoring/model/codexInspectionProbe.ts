import type { AxiosRequestConfig } from 'axios';
import type { TFunction } from 'i18next';
import { requestCodexUsageRaw } from '@/services/api/codexQuota';
import type { AuthFileItem, CodexRateLimitInfo } from '@/types';
import {
  getAuthFileStatusIdentityKey,
  readAuthFileStatusAccountId,
  readAuthFileStatusAccountSnapshot,
  readAuthFileStatusCodexMember,
} from '@/utils/authFileStatusMutation';
import {
  buildCodexQuotaWindowInfos,
  classifyCodexRateLimitWindows,
  deriveCodexRateLimitUsedPercent,
  getCodexQuotaWindowUsedPercent,
  hasCodexQuotaInventory,
  isCodexRateLimitReached,
  isDisabledAuthFile,
  normalizePlanType,
  resolveAuthProvider,
  resolveCodexPlanType,
} from '@/utils/quota';
import { normalizeAuthIndex } from '@/utils/usage';
import {
  type CodexInspectionAccount,
  type CodexInspectionLogHandler,
  type CodexInspectionResultItem,
  type CodexInspectionSettings,
} from '@/features/monitoring/codexInspection';
import { readString } from './codexInspectionSettings';

const QUOTA_BODY_PATTERNS = ['quota exhausted', 'limit reached', 'payment_required'];
const MAX_INSPECTION_ERROR_DETAIL_LENGTH = 2048;
const identityT = ((key: string) => key) as TFunction;

const formatCodexInspectionAction = (action: string, t: TFunction) => {
  switch (action) {
    case 'delete':
      return t('monitoring.codex_inspection_action_delete');
    case 'disable':
      return t('monitoring.codex_inspection_action_disable');
    case 'enable':
      return t('monitoring.codex_inspection_action_enable');
    case 'reauth':
      return t('monitoring.codex_inspection_action_reauth');
    case 'keep':
    default:
      return t('monitoring.codex_inspection_action_keep');
  }
};

const truncateInspectionDetail = (value: unknown) => {
  const text = readString(value);
  if (!text) return '';
  if (text.length <= MAX_INSPECTION_ERROR_DETAIL_LENGTH) return text;
  return `${text.slice(0, MAX_INSPECTION_ERROR_DETAIL_LENGTH - 3)}...`;
};

const readAuthFileName = (file: AuthFileItem) => {
  const name = readString(file.name);
  if (name) return name;
  const id = readString(file.id);
  if (id) return id;
  const authIndex = normalizeAuthIndex(file['auth_index'] ?? file.authIndex);
  return authIndex || 'unknown-auth-file';
};

const readDisplayAccount = (file: AuthFileItem) =>
  readAuthFileStatusAccountSnapshot(file) ||
  readString(file.label) ||
  readString(file.name) ||
  readString(file.id) ||
  normalizeAuthIndex(file['auth_index'] ?? file.authIndex) ||
  '-';

const buildInspectionAccountKey = ({
  fileName,
  runtimeId,
  accountSnapshot,
  authIndex,
  accountId,
  provider,
}: Pick<
  CodexInspectionAccount,
  'fileName' | 'runtimeId' | 'accountSnapshot' | 'authIndex' | 'accountId' | 'provider'
>): string =>
  getAuthFileStatusIdentityKey({
    name: fileName,
    runtimeId,
    authIndex,
    provider,
    accountId,
    accountSnapshot,
  });

export const toInspectionAccount = (file: AuthFileItem): CodexInspectionAccount => {
  const runtimeId = readString(file.id) || null;
  const fileName = readAuthFileName(file);
  const displayAccount = readDisplayAccount(file);
  const authIndex = normalizeAuthIndex(file['auth_index'] ?? file.authIndex);
  const accountId = readAuthFileStatusAccountId(file);
  const provider = resolveAuthProvider(file);
  const accountSnapshot =
    (provider === 'codex'
      ? readAuthFileStatusCodexMember(file)
      : readAuthFileStatusAccountSnapshot(file)) || null;
  return {
    key: buildInspectionAccountKey({
      fileName,
      runtimeId,
      accountSnapshot,
      authIndex,
      accountId,
      provider,
    }),
    runtimeId,
    fileName,
    displayAccount,
    accountSnapshot,
    authIndex,
    accountId,
    provider,
    disabled: isDisabledAuthFile(file),
    autoRecoverOwned: false,
    status: readString(file.status),
    state: readString(file.state),
    raw: file,
  };
};

const withRetry = async <T>(retries: number, task: () => Promise<T>): Promise<T> => {
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
};

type CodexInspectionDecision = Pick<
  CodexInspectionResultItem,
  'action' | 'actionReason' | 'usedPercent' | 'isQuota'
>;

type UnauthorizedReason = 'unknown' | 'expired' | 'invalidated';

const isDeactivatedWorkspaceResponse = (statusCode: number, bodyText: string): boolean =>
  statusCode === 402 && bodyText.toLowerCase().includes('deactivated_workspace');

const resolveDeactivatedWorkspaceProbeAction = (
  usedPercent: number | null
): CodexInspectionDecision => ({
  action: 'delete',
  actionReason: 'API returned 402: workspace deactivated; recommend deleting account',
  usedPercent,
  isQuota: false,
});

const classifyUnauthorizedReason = (bodyText: string): UnauthorizedReason => {
  const normalized = bodyText.trim().toLowerCase();
  if (
    normalized.includes('provided authentication token is expired') ||
    normalized.includes('authentication token is expired') ||
    normalized.includes('token is expired')
  ) {
    return 'expired';
  }
  if (
    normalized.includes('authentication token has been invalidated') ||
    normalized.includes('token has been invalidated') ||
    normalized.includes('token is invalidated')
  ) {
    return 'invalidated';
  }
  return 'unknown';
};

const resolveUnauthorizedProbeAction = (
  bodyText: string,
  usedPercent: number | null
): CodexInspectionDecision => {
  switch (classifyUnauthorizedReason(bodyText)) {
    case 'expired':
      return {
        action: 'reauth',
        actionReason: 'API returned 401: login expired; recommend signing in again',
        usedPercent,
        isQuota: false,
      };
    case 'invalidated':
      return {
        action: 'reauth',
        actionReason: 'API returned 401: auth token invalidated; recommend signing in again',
        usedPercent,
        isQuota: false,
      };
    default:
      return {
        action: 'reauth',
        actionReason: 'API returned 401: authentication failed; recommend signing in again',
        usedPercent,
        isQuota: false,
      };
  }
};

const resolveLegacyProbeAction = (
  account: CodexInspectionAccount,
  statusCode: number,
  bodyText: string,
  usedPercent: number | null,
  isQuota: boolean,
  threshold: number
): CodexInspectionDecision => {
  const overThreshold = usedPercent !== null && usedPercent >= threshold;
  if (statusCode === 401) {
    return resolveUnauthorizedProbeAction(bodyText, usedPercent);
  }
  if (isQuota || overThreshold) {
    if (account.disabled) {
      return {
        action: 'keep',
        actionReason: overThreshold ? 'Quota exceeds threshold, but account is disabled' : 'Quota exhausted, but account is disabled',
        usedPercent,
        isQuota,
      };
    }
    return {
      action: 'disable',
      actionReason: overThreshold ? 'Quota exceeds threshold; recommend disabling account' : 'Quota exhausted; recommend disabling account',
      usedPercent,
      isQuota,
    };
  }
  if (statusCode === 200 && account.disabled && usedPercent !== null) {
    return {
      action: 'enable',
      actionReason: 'Account recovered; recommend re-enabling',
      usedPercent,
      isQuota: false,
    };
  }
  if (statusCode === 200 && account.disabled) {
    return {
      action: 'keep',
      actionReason: 'Quota information incomplete; cannot confirm recovery, keeping account',
      usedPercent,
      isQuota: false,
    };
  }
  return {
    action: 'keep',
    actionReason: 'No action needed',
    usedPercent,
    isQuota: false,
  };
};

const resolveWindowAwareProbeAction = (
  account: CodexInspectionAccount,
  statusCode: number,
  bodyText: string,
  rateLimit: CodexRateLimitInfo | null,
  threshold: number,
  planType?: string | null
): CodexInspectionDecision | null => {
  if (!rateLimit) return null;

  const { fiveHourWindow, weeklyWindow, monthlyWindow, longWindow } = classifyCodexRateLimitWindows(
    rateLimit,
    {
      teamPlan: normalizePlanType(planType) === 'team',
    }
  );
  const longWindowUsedPercent = getCodexQuotaWindowUsedPercent(longWindow);
  if (!longWindow || longWindowUsedPercent === null) {
    return {
      action: 'keep',
      actionReason: 'Quota information incomplete; keeping account',
      usedPercent: deriveCodexRateLimitUsedPercent(rateLimit),
      isQuota: false,
    };
  }

  const fiveHourUsedPercent = getCodexQuotaWindowUsedPercent(fiveHourWindow);
  const longWindowLabel =
    longWindow === weeklyWindow ? 'Weekly quota' : longWindow === monthlyWindow ? 'Monthly quota' : 'Long-term quota';
  const longWindowOverThreshold = longWindowUsedPercent >= threshold;
  const fiveHourOverThreshold = fiveHourUsedPercent !== null && fiveHourUsedPercent >= threshold;

  if (statusCode === 401) {
    return resolveUnauthorizedProbeAction(bodyText, longWindowUsedPercent);
  }

  if (longWindowOverThreshold) {
    if (account.disabled) {
      return {
        action: 'keep',
        actionReason: `${longWindowLabel} reached threshold, but account is disabled`,
        usedPercent: longWindowUsedPercent,
        isQuota: true,
      };
    }
    return {
      action: 'disable',
      actionReason: `${longWindowLabel} reached threshold; recommend disabling account`,
      usedPercent: longWindowUsedPercent,
      isQuota: true,
    };
  }

  if (account.disabled) {
    if (fiveHourOverThreshold) {
      return {
        action: 'keep',
        actionReason: `5-hour quota still exceeds threshold; ${longWindowLabel} is available but account stays disabled`,
        usedPercent: longWindowUsedPercent,
        isQuota: true,
      };
    }
    return {
      action: 'enable',
      actionReason: `${longWindowLabel} is available; recommend enabling account immediately`,
      usedPercent: longWindowUsedPercent,
      isQuota: false,
    };
  }

  if (fiveHourOverThreshold) {
    return {
      action: 'keep',
      actionReason: `5-hour quota reached threshold, but ${longWindowLabel} is available; not disabling account for now`,
      usedPercent: longWindowUsedPercent,
      isQuota: false,
    };
  }

  return {
    action: 'keep',
    actionReason: `${longWindowLabel} is available; no action needed`,
    usedPercent: longWindowUsedPercent,
    isQuota: false,
  };
};

const resolveProbeAction = (
  account: CodexInspectionAccount,
  statusCode: number,
  bodyText: string,
  rateLimit: CodexRateLimitInfo | null,
  usedPercent: number | null,
  isQuota: boolean,
  threshold: number,
  planType?: string | null
): CodexInspectionDecision => {
  if (isDeactivatedWorkspaceResponse(statusCode, bodyText)) {
    return resolveDeactivatedWorkspaceProbeAction(usedPercent);
  }

  const windowAwareDecision = resolveWindowAwareProbeAction(
    account,
    statusCode,
    bodyText,
    rateLimit,
    threshold,
    planType
  );
  if (windowAwareDecision) return windowAwareDecision;
  return resolveLegacyProbeAction(account, statusCode, bodyText, usedPercent, isQuota, threshold);
};

export const inspectSingleAccount = async (
  account: CodexInspectionAccount,
  settings: CodexInspectionSettings,
  onLog?: CodexInspectionLogHandler,
  t: TFunction = identityT,
  scopedRequestConfig?: AxiosRequestConfig
): Promise<CodexInspectionResultItem> => {
  if (!account.authIndex) {
    onLog?.(
      'warning',
      t('monitoring.codex_inspection_log_missing_auth_index', {
        account: account.displayAccount,
      }),
      {
        fileName: account.fileName,
        displayAccount: account.displayAccount,
      }
    );
    return {
      ...account,
      action: 'keep',
      actionReason: 'Missing auth_index; keeping account',
      statusCode: null,
      usedPercent: null,
      isQuota: false,
      autoRecoverEligible: false,
      error: 'Missing auth_index',
      planType: resolveCodexPlanType(account.raw),
      quotaWindows: [],
      errorKind: 'missing_auth_index',
      errorDetail: 'Missing auth_index',
    };
  }

  const authIndex = account.authIndex;
  const requestConfig: AxiosRequestConfig = {
    ...(scopedRequestConfig ?? {}),
    ...(settings.timeout > 0 ? { timeout: settings.timeout } : {}),
  };

  try {
    const { result, payload } = await withRetry(settings.retries, () =>
      requestCodexUsageRaw({
        authIndex,
        accountId: account.accountId,
        userAgent: settings.userAgent,
        requestConfig,
      })
    );

    const planType =
      normalizePlanType(payload?.plan_type ?? payload?.planType) ??
      resolveCodexPlanType(account.raw);
    const quotaWindows = payload ? buildCodexQuotaWindowInfos(payload, { planType }) : [];

    if (!result.hasStatusCode) {
      onLog?.(
        'warning',
        t('monitoring.codex_inspection_log_missing_status', {
          account: account.displayAccount,
        }),
        {
          fileName: account.fileName,
          displayAccount: account.displayAccount,
          body: truncateInspectionDetail(result.bodyText),
        }
      );
      const errorDetail = truncateInspectionDetail(result.bodyText) || 'Probe response missing status_code';
      return {
        ...account,
        action: 'keep',
        actionReason: 'Probe response missing status_code; keeping account',
        statusCode: null,
        usedPercent: null,
        isQuota: false,
        autoRecoverEligible: false,
        error: 'Response missing status_code',
        planType,
        quotaWindows,
        errorKind: 'missing_status',
        errorDetail,
      };
    }

    const rateLimit = payload?.rate_limit ?? payload?.rateLimit ?? null;
    const usedPercent = deriveCodexRateLimitUsedPercent(rateLimit);
    const bodyText = result.bodyText.toLowerCase();
    const isQuota =
      result.statusCode === 402 ||
      QUOTA_BODY_PATTERNS.some((pattern) => bodyText.includes(pattern)) ||
      isCodexRateLimitReached(rateLimit) ||
      (usedPercent !== null && usedPercent >= settings.usedPercentThreshold);
    const decision = resolveProbeAction(
      account,
      result.statusCode,
      result.bodyText,
      rateLimit,
      usedPercent,
      isQuota,
      settings.usedPercentThreshold,
      planType
    );
    const autoRecoverEligible = decision.action === 'enable' && account.autoRecoverOwned;
    const actionReason =
      decision.action === 'enable' && !autoRecoverEligible
        ? `${decision.actionReason}; disable source is not managed by inspection; manual enable only`
        : decision.actionReason;

    const successLevel =
      decision.action === 'delete' || decision.action === 'reauth'
        ? 'error'
        : decision.action === 'disable'
          ? 'warning'
          : decision.action === 'enable'
            ? 'success'
            : 'info';
    const percentText =
      decision.usedPercent === null ? '--' : `${decision.usedPercent.toFixed(1)}%`;
    onLog?.(
      successLevel,
      t('monitoring.codex_inspection_log_result', {
        account: account.displayAccount,
        action: formatCodexInspectionAction(decision.action, t),
        status: result.statusCode,
        percent: percentText,
      }),
      {
        fileName: account.fileName,
        displayAccount: account.displayAccount,
        action: decision.action,
        statusCode: result.statusCode,
        usedPercent: decision.usedPercent,
        isQuota: decision.isQuota,
      }
    );

    return {
      ...account,
      action: decision.action,
      actionReason,
      statusCode: result.statusCode,
      usedPercent: decision.usedPercent,
      isQuota: decision.isQuota,
      autoRecoverEligible,
      error: '',
      planType,
      quotaWindows,
      quotaInventoryObserved: payload ? hasCodexQuotaInventory(payload) : false,
      errorKind: result.statusCode >= 200 && result.statusCode < 300 ? '' : 'http_status',
      errorDetail:
        result.statusCode >= 200 && result.statusCode < 300
          ? ''
          : truncateInspectionDetail(result.bodyText),
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error || 'Probe failed');
    const errorDetail = truncateInspectionDetail(errorMessage) || 'Probe failed';
    onLog?.(
      'warning',
      t('monitoring.codex_inspection_log_request_error', {
        account: account.displayAccount,
        message: errorMessage,
      }),
      {
        fileName: account.fileName,
        displayAccount: account.displayAccount,
        error: errorDetail,
      }
    );
    return {
      ...account,
      action: 'keep',
      actionReason: 'Probe failed; keeping account',
      statusCode: null,
      usedPercent: null,
      isQuota: false,
      autoRecoverEligible: false,
      error: errorMessage,
      planType: resolveCodexPlanType(account.raw),
      quotaWindows: [],
      errorKind: 'request_error',
      errorDetail,
    };
  }
};
