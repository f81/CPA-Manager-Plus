/**
 * Common type definitions
 */

export type Theme = 'white' | 'dark' | 'auto';

export type VisualEffectsMode = 'full' | 'reduced';

export type Language = 'en' | 'ru';

export type NotificationType = 'info' | 'success' | 'warning' | 'error';

export interface Notification {
  id: string;
  message: string;
  type: NotificationType;
  duration?: number;
}

export interface ApiResponse<T = unknown> {
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginationState {
  currentPage: number;
  pageSize: number;
  totalPages: number;
  totalItems?: number;
}

export interface LoadingState {
  isLoading: boolean;
  error: Error | null;
}

// Generic async state
export interface AsyncState<T> extends LoadingState {
  data: T | null;
}
