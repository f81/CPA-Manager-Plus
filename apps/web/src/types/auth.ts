/**
 * Authentication-related type definitions
 * Based on src/modules/login.js and src/core/connection.js in the original project
 */

export type AuthSessionMode = 'manager_embedded' | 'external_panel';

// Login credentials
export interface LoginCredentials {
  apiBase: string;
  managementKey: string;
  rememberPassword?: boolean;
  sessionMode?: AuthSessionMode;
  sessionPanelBase?: string;
}

export type LoginRecoveryMode = 'manager_config';

export interface LoginResult {
  recoveryMode?: LoginRecoveryMode;
}

export type RestoreSessionResult = LoginResult | false;

// Authentication state
export interface AuthState {
  isAuthenticated: boolean;
  apiBase: string;
  managementKey: string;
  rememberPassword: boolean;
  serverVersion: string | null;
  serverCommit: string | null;
  serverBuildDate: string | null;
  supportsPlugin: boolean;
}

// Connection state
export type ConnectionStatus = 'connected' | 'disconnected' | 'connecting' | 'error';

export interface ConnectionInfo {
  status: ConnectionStatus;
  lastCheck: Date | null;
  error: string | null;
}
