/**
 * Log-related types
 * Based on src/modules/logs.js in the original project
 */

// Log levels
export type LogLevel = 'info' | 'warn' | 'error' | 'debug';

// Log entry
export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  details?: unknown;
}

// Log filters
export interface LogFilter {
  level?: LogLevel;
  searchQuery: string;
  startTime?: Date;
  endTime?: Date;
}
