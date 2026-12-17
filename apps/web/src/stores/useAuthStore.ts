/**
 * Authentication state management
 * Migrated from src/modules/login.js and src/core/connection.js in the original project
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type {
  AuthSessionMode,
  AuthState,
  LoginCredentials,
  LoginResult,
  RestoreSessionResult,
  ConnectionStatus,
} from '@/types';
import { STORAGE_KEY_AUTH } from '@/utils/constants';
import { obfuscatedStorage } from '@/services/storage/secureStorage';
import { apiClient } from '@/services/api/client';
import { usageServiceApi } from '@/services/api/usageService';
import { useConfigStore } from './useConfigStore';
import { useModelsStore } from './useModelsStore';
import { useQuotaStore } from './useQuotaStore';
import { useUsageServiceStore } from './useUsageServiceStore';
import { detectApiBaseFromLocation, normalizeApiBase } from '@/utils/connection';
import { sha256Hex } from '@/utils/apiKeyHash';
import { getObfuscationVersion } from '@/utils/encryption';

interface AuthStoreState extends AuthState {
  sessionMode: AuthSessionMode | '';
  sessionPanelBase: string;
  connectionStatus: ConnectionStatus;
  connectionError: string | null;

  // Actions
  login: (credentials: LoginCredentials) => Promise<LoginResult>;
  logout: () => void;
  checkAuth: () => Promise<boolean>;
  restoreSession: (options?: RestoreSessionOptions) => Promise<RestoreSessionResult>;
  updateManagementKey: (managementKey: string) => void;
  updateServerVersion: (
    version: string | null,
    buildDate?: string | null,
    commit?: string | null
  ) => void;
  updateServerPluginSupport: (supportsPlugin: boolean) => void;
  updateConnectionStatus: (status: ConnectionStatus, error?: string | null) => void;
}

interface RestoreSessionOptions {
  expectedMode?: AuthSessionMode;
  expectedPanelBase?: string;
}

let restoreSessionPromise: Promise<RestoreSessionResult> | null = null;

const LEGACY_AUTH_KEYS = ['apiBase', 'apiUrl', 'managementKey'] as const;

type PendingLegacyAuthSnapshot = {
  auth: string | null;
  apiBase: string | null;
  apiUrl: string | null;
  managementKey: string | null;
};

/**
 * Auth persistence write gate: while unverified v1 obfuscated data exists, delay/block writes to localStorage
 * to prevent credentials decrypted incorrectly due to a User-Agent change from being overwritten and persisted as v2 prematurely.
 */
let deferAuthPersistence = false;
let pendingLegacyAuthSnapshot: PendingLegacyAuthSnapshot | null = null;
let pendingLegacyRestoreInFlight = false;

function captureLegacyAuthSnapshot(): PendingLegacyAuthSnapshot {
  try {
    return {
      auth: localStorage.getItem(STORAGE_KEY_AUTH),
      apiBase: localStorage.getItem('apiBase'),
      apiUrl: localStorage.getItem('apiUrl'),
      managementKey: localStorage.getItem('managementKey'),
    };
  } catch {
    return {
      auth: null,
      apiBase: null,
      apiUrl: null,
      managementKey: null,
    };
  }
}

function legacyAuthSnapshotMatches(snapshot: PendingLegacyAuthSnapshot | null): boolean {
  if (!snapshot) return false;
  try {
    return (
      localStorage.getItem(STORAGE_KEY_AUTH) === snapshot.auth &&
      localStorage.getItem('apiBase') === snapshot.apiBase &&
      localStorage.getItem('apiUrl') === snapshot.apiUrl &&
      localStorage.getItem('managementKey') === snapshot.managementKey
    );
  } catch {
    return false;
  }
}

function isV1StoredValue(key: string): boolean {
  try {
    const raw = localStorage.getItem(key);
    return getObfuscationVersion(raw || '') === 'v1';
  } catch {
    return false;
  }
}

function hasPendingV1AuthStorage(): boolean {
  if (isV1StoredValue(STORAGE_KEY_AUTH)) {
    return true;
  }
  return LEGACY_AUTH_KEYS.some((key) => isV1StoredValue(key));
}

function clearLegacyAuthKeys(): void {
  LEGACY_AUTH_KEYS.forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore storage access errors
    }
  });
}

const sessionMatchesExpectedRuntime = ({
  expectedMode,
  expectedPanelBase,
  resolvedBase,
  sessionMode,
}: {
  expectedMode?: AuthSessionMode;
  expectedPanelBase?: string;
  resolvedBase: string;
  sessionMode: AuthSessionMode | '';
}) => {
  const normalizedExpectedPanelBase = normalizeApiBase(expectedPanelBase || '');
  if (!expectedMode) return true;
  if (sessionMode && sessionMode !== expectedMode) return false;
  if (expectedMode === 'manager_embedded' && normalizedExpectedPanelBase) {
    return resolvedBase === normalizedExpectedPanelBase;
  }
  if (expectedMode === 'external_panel' && normalizedExpectedPanelBase) {
    return resolvedBase === normalizedExpectedPanelBase;
  }
  return true;
};

export const useAuthStore = create<AuthStoreState>()(
  persist(
    (set, get) => ({
      // Initial state
      isAuthenticated: false,
      apiBase: '',
      managementKey: '',
      rememberPassword: false,
      serverVersion: null,
      serverCommit: null,
      serverBuildDate: null,
      supportsPlugin: false,
      sessionMode: '',
      sessionPanelBase: '',
      connectionStatus: 'disconnected',
      connectionError: null,

      // Restore the session and log in automatically
      restoreSession: (options) => {
        if (restoreSessionPromise) return restoreSessionPromise;

        restoreSessionPromise = (async () => {
          if (pendingLegacyAuthSnapshot !== null) {
            if (!legacyAuthSnapshotMatches(pendingLegacyAuthSnapshot)) {
              // The snapshot created during hydration was modified by another context before restoreSession started (e.g. another tab logged in successfully).
              // This tab's in-memory state is stale; keep deferAuthPersistence = true to block overwrite writes and abandon this stale auto-restore.
              set({
                connectionStatus: 'disconnected',
              });
              return false;
            }
            deferAuthPersistence = true;
          } else if (hasPendingV1AuthStorage()) {
            deferAuthPersistence = true;
            pendingLegacyAuthSnapshot = captureLegacyAuthSnapshot();
          } else {
            deferAuthPersistence = false;
            pendingLegacyAuthSnapshot = null;
            obfuscatedStorage.migratePlaintextKeys(['apiBase', 'apiUrl', 'managementKey']);
          }

          const wasLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
          const legacyBase =
            obfuscatedStorage.getItem<string>('apiBase') ||
            obfuscatedStorage.getItem<string>('apiUrl', { encrypt: true });
          const legacyKey = obfuscatedStorage.getItem<string>('managementKey');

          const { apiBase, managementKey, rememberPassword, sessionMode } = get();
          const resolvedBase = normalizeApiBase(
            apiBase || legacyBase || detectApiBaseFromLocation()
          );
          const resolvedKey = managementKey || legacyKey || '';
          const resolvedRememberPassword =
            rememberPassword || Boolean(managementKey) || Boolean(legacyKey);

          if (
            !sessionMatchesExpectedRuntime({
              expectedMode: options?.expectedMode,
              expectedPanelBase: options?.expectedPanelBase,
              resolvedBase,
              sessionMode,
            })
          ) {
            const fallbackBase = normalizeApiBase(
              options?.expectedPanelBase || detectApiBaseFromLocation()
            );
            set({
              apiBase: fallbackBase,
              managementKey: '',
              rememberPassword: false,
              sessionMode: options?.expectedMode ?? '',
              sessionPanelBase: normalizeApiBase(options?.expectedPanelBase || ''),
            });
            apiClient.setConfig({ apiBase: fallbackBase, managementKey: '' });
            localStorage.removeItem('isLoggedIn');
            return false;
          }

          set({
            apiBase: resolvedBase,
            managementKey: resolvedKey,
            rememberPassword: resolvedRememberPassword,
            sessionMode: options?.expectedMode ?? sessionMode,
            sessionPanelBase: normalizeApiBase(
              options?.expectedPanelBase || get().sessionPanelBase
            ),
          });
          apiClient.setConfig({ apiBase: resolvedBase, managementKey: resolvedKey });

          if (wasLoggedIn && resolvedBase && resolvedKey) {
            const isLegacyRestore = pendingLegacyAuthSnapshot !== null;
            if (isLegacyRestore) {
              pendingLegacyRestoreInFlight = true;
            }
            try {
              const restoredSessionMode = options?.expectedMode ?? (sessionMode || undefined);
              const result = (await get().login({
                apiBase: resolvedBase,
                managementKey: resolvedKey,
                rememberPassword: resolvedRememberPassword,
                sessionMode: restoredSessionMode,
                sessionPanelBase: options?.expectedPanelBase || get().sessionPanelBase,
              })) as LoginResult & { stale?: boolean };
              if (result?.stale) {
                return false;
              }
              return result.recoveryMode ? result : {};
            } catch (error) {
              console.warn('Auto login failed:', error);

              const status =
                error && typeof error === 'object' && 'status' in error && typeof (error as { status: unknown }).status === 'number'
                  ? (error as { status: number }).status
                  : error && typeof error === 'object' && 'statusCode' in error && typeof (error as { statusCode: unknown }).statusCode === 'number'
                    ? (error as { statusCode: number }).statusCode
                    : undefined;

              if (status === 401) {
                const isStaleLegacyRestore =
                  pendingLegacyAuthSnapshot !== null &&
                  !legacyAuthSnapshotMatches(pendingLegacyAuthSnapshot);

                if (!isStaleLegacyRestore) {
                  pendingLegacyAuthSnapshot = null;
                  deferAuthPersistence = false;
                  clearLegacyAuthKeys();
                  try {
                    localStorage.removeItem('isLoggedIn');
                  } catch {
                    // ignore
                  }
                  set({
                    isAuthenticated: false,
                    managementKey: '',
                    rememberPassword: false,
                    connectionStatus: 'disconnected',
                  });
                } else {
                  // Shared storage was updated by another context during the request (e.g. another tab logged in and wrote v2),
                  // so this 401 belongs to a stale request result and must not overwrite the latest shared storage state.
                  // Keep deferAuthPersistence = true to block overwrite writes to storage.
                  set({
                    isAuthenticated: false,
                    connectionStatus: 'disconnected',
                  });
                }
              }

              return false;
            } finally {
              pendingLegacyRestoreInFlight = false;
            }
          }

          return false;
        })();

        return restoreSessionPromise;
      },

      // Login
      login: async (credentials) => {
        const apiBase = normalizeApiBase(credentials.apiBase);
        const managementKey = credentials.managementKey.trim();
        const rememberPassword = credentials.rememberPassword ?? get().rememberPassword ?? false;
        const sessionMode = credentials.sessionMode ?? get().sessionMode;
        const sessionPanelBase = normalizeApiBase(
          credentials.sessionPanelBase || get().sessionPanelBase
        );
        const quotaCacheScope = sha256Hex(`${apiBase}\u0000${managementKey}`);

        const markAuthenticated = (
          result: LoginResult = {},
          onAccepted?: () => void
        ) => {
          if (pendingLegacyRestoreInFlight) {
            if (
              pendingLegacyAuthSnapshot &&
              !legacyAuthSnapshotMatches(pendingLegacyAuthSnapshot)
            ) {
              // Shared storage was updated by another context during the auto-restore request, so this stale auto-restore result is no longer valid.
              // Do not commit auth results to shared storage or clear legacy keys.
              // Keep deferAuthPersistence = true to block overwrite writes.
              // Note: never call clearUsageServiceConfig(); a stale transaction must not modify any shared persistent store.
              set({
                isAuthenticated: false,
                connectionStatus: 'disconnected',
              });
              return { ...result, stale: true } as LoginResult & { stale?: boolean };
            }
          }

          pendingLegacyAuthSnapshot = null;
          deferAuthPersistence = false;
          clearLegacyAuthKeys();

          onAccepted?.();

          useQuotaStore.getState().activateQuotaCacheScope(quotaCacheScope);
          apiClient.setConfig({ apiBase, managementKey });
          set({
            isAuthenticated: true,
            apiBase,
            managementKey,
            rememberPassword,
            sessionMode,
            sessionPanelBase,
            connectionStatus: 'connected',
            connectionError: null,
          });
          if (rememberPassword) {
            localStorage.setItem('isLoggedIn', 'true');
          } else {
            localStorage.removeItem('isLoggedIn');
          }
          return result;
        };

        try {
          set({
            connectionStatus: 'connecting',
            supportsPlugin: false,
            serverVersion: null,
            serverCommit: null,
            serverBuildDate: null,
          });
          useModelsStore.getState().clearCache();

          // Configure the API client
          apiClient.setConfig({
            apiBase,
            managementKey,
          });

          // Test the connection by fetching config
          try {
            await useConfigStore.getState().fetchConfig(undefined, true);
          } catch (error) {
            if (sessionMode !== 'manager_embedded') {
              throw error;
            }
            await usageServiceApi.getManagerConfig(apiBase, managementKey);
            return markAuthenticated(
              { recoveryMode: 'manager_config' },
              () => {
                useConfigStore.getState().clearCache();
                useUsageServiceStore.getState().setUsageServiceConfig(
                  {
                    enabled: true,
                    serviceBase: apiBase,
                  },
                  {
                    panelBase: sessionPanelBase || apiBase,
                    panelHostMode: 'manager_embedded',
                  }
                );
              }
            );
          }

          // Login succeeded
          return markAuthenticated();
        } catch (error: unknown) {
          const message =
            error instanceof Error
              ? error.message
              : typeof error === 'string'
                ? error
                : 'Connection failed';
          set({
            connectionStatus: 'error',
            connectionError: message || 'Connection failed',
            supportsPlugin: false,
          });
          throw error;
        }
      },

      // Logout
      logout: () => {
        pendingLegacyRestoreInFlight = false;
        pendingLegacyAuthSnapshot = null;
        deferAuthPersistence = false;
        clearLegacyAuthKeys();
        restoreSessionPromise = null;
        useConfigStore.getState().clearCache();
        useModelsStore.getState().clearCache();
        useQuotaStore.getState().clearQuotaCache();
        useUsageServiceStore.getState().clearUsageServiceConfig();
        apiClient.setConfig({ apiBase: '', managementKey: '' });
        set({
          isAuthenticated: false,
          apiBase: '',
          managementKey: '',
          serverVersion: null,
          serverCommit: null,
          serverBuildDate: null,
          supportsPlugin: false,
          sessionMode: '',
          sessionPanelBase: '',
          connectionStatus: 'disconnected',
          connectionError: null,
        });
        localStorage.removeItem('isLoggedIn');
      },

      // Check authentication state
      checkAuth: async () => {
        const { managementKey, apiBase } = get();

        if (!managementKey || !apiBase) {
          return false;
        }

        try {
          // Reconfigure the client
          apiClient.setConfig({ apiBase, managementKey });
          set({
            supportsPlugin: false,
            serverVersion: null,
            serverCommit: null,
            serverBuildDate: null,
          });

          // Verify the connection
          await useConfigStore.getState().fetchConfig();

          set({
            isAuthenticated: true,
            connectionStatus: 'connected',
          });

          return true;
        } catch {
          set({
            isAuthenticated: false,
            connectionStatus: 'error',
            supportsPlugin: false,
          });
          return false;
        }
      },

      // Update the current session key (e.g. sync client credentials after changing the Admin Key online)
      updateManagementKey: (nextKey) => {
        const trimmed = nextKey.trim();
        if (!trimmed) {
          return;
        }
        const { apiBase } = get();
        if (apiBase) {
          const quotaCacheScope = sha256Hex(`${apiBase}\u0000${trimmed}`);
          useQuotaStore.getState().activateQuotaCacheScope(quotaCacheScope);
          apiClient.setConfig({ apiBase, managementKey: trimmed });
        }
        set({ managementKey: trimmed });
      },

      // Update the server version
      updateServerVersion: (version, buildDate, commit) => {
        set({
          serverVersion: version || null,
          serverCommit: commit || null,
          serverBuildDate: buildDate || null,
        });
      },

      updateServerPluginSupport: (supportsPlugin) => {
        set({ supportsPlugin });
      },

      // Update the connection status
      updateConnectionStatus: (status, error = null) => {
        set({
          connectionStatus: status,
          connectionError: error,
        });
      },
    }),
    {
      name: STORAGE_KEY_AUTH,
      storage: createJSONStorage(() => ({
        getItem: (name) => {
          if (isV1StoredValue(name)) {
            deferAuthPersistence = true;
            if (!pendingLegacyAuthSnapshot) {
              pendingLegacyAuthSnapshot = captureLegacyAuthSnapshot();
            }
          }
          const data = obfuscatedStorage.getItem<AuthStoreState>(name);
          return data ? JSON.stringify(data) : null;
        },
        setItem: (name, value) => {
          if (deferAuthPersistence) {
            return;
          }
          obfuscatedStorage.setItem(name, JSON.parse(value));
        },
        removeItem: (name) => {
          obfuscatedStorage.removeItem(name);
        },
      })),
      partialize: (state) => ({
        apiBase: state.apiBase,
        ...(state.rememberPassword ? { managementKey: state.managementKey } : {}),
        rememberPassword: state.rememberPassword,
        serverVersion: state.serverVersion,
        serverBuildDate: state.serverBuildDate,
        sessionMode: state.sessionMode,
        sessionPanelBase: state.sessionPanelBase,
      }),
    }
  )
);

// Listen for global unauthorized events
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('unauthorized', () => {
    // While v1 credential verification is pending,
    // a 401 from an intermediate request does not necessarily mean the current remembered credential is invalid,
    // especially in manager_embedded mode where the saved CPA Management Key may be stale.
    // Let restoreSession / login error handling make the final auth decision so an early logout does not lift the write gate prematurely.
    if (deferAuthPersistence) {
      return;
    }

    useAuthStore.getState().logout();
  });

  window.addEventListener('server-version-update', ((e: CustomEvent) => {
    const detail = e.detail || {};
    useAuthStore
      .getState()
      .updateServerVersion(detail.version || null, detail.buildDate || null, detail.commit || null);
  }) as EventListener);

  window.addEventListener('server-plugin-support-update', ((e: CustomEvent) => {
    useAuthStore.getState().updateServerPluginSupport(e.detail?.supportsPlugin === true);
  }) as EventListener);
}
