/**
 * API-related type definitions
 * Based on src/core/api-client.js and each module's API in the original project
 */

// HTTP methods
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

// API client configuration
export interface ApiClientConfig {
  apiBase: string;
  managementKey: string;
  timeout?: number;
}

// Request options
export interface RequestOptions {
  method?: HttpMethod;
  headers?: Record<string, string>;
  params?: Record<string, unknown>;
  data?: unknown;
}

// Server version information
export interface ServerVersion {
  version: string;
  buildDate?: string;
}

// API error
export type ApiError = Error & {
  status?: number;
  code?: string;
  details?: unknown;
  data?: unknown;
};
