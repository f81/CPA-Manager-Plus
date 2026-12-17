/**
 * OAuth-related types
 * Based on src/modules/oauth.js in the original project
 */

// OAuth provider type
export type OAuthProvider = 'codex' | 'anthropic' | 'antigravity' | 'kimi';

// OAuth flow state
export interface OAuthFlow {
  provider: OAuthProvider;
  deviceCode: string;
  userCode: string;
  verificationUrl: string;
  expiresAt: Date;
  interval: number;
  status: 'pending' | 'authorized' | 'expired' | 'error';
}

// OAuth configuration
export interface OAuthConfig {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
}

// OAuth excluded model list
export interface OAuthExcludedModels {
  models: string[];
}

// OAuth model aliases
export interface OAuthModelAliasEntry {
  name: string;
  alias: string;
  fork?: boolean;
  displayName?: string;
  forceMapping?: boolean;
}

export type OAuthModelAlias = Record<string, OAuthModelAliasEntry[]>;
