/**
 * Helper utilities
 * Migrated from src/utils/array.js, dom.js, and html.js in the original project
 */

/**
 * Normalize an array response (handles backends that may not return an array)
 */
export function normalizeArrayResponse<T>(data: T | T[] | null | undefined): T[] {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  return [data];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function getErrorMessage(error: unknown, fallback = 'Unknown error'): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error.trim()) return error.trim();
  if (isRecord(error)) {
    const message = error.message;
    if (typeof message === 'string' && message.trim()) return message.trim();
    const errorValue = error.error;
    if (typeof errorValue === 'string' && errorValue.trim()) return errorValue.trim();
    if (isRecord(errorValue) && typeof errorValue.message === 'string' && errorValue.message.trim()) {
      return errorValue.message.trim();
    }
  }
  return fallback;
}

/**
 * Debounce function
 */
export function debounce<This, Args extends unknown[], Return>(
  func: (this: This, ...args: Args) => Return,
  delay: number
): (this: This, ...args: Args) => void {
  let timeoutId: ReturnType<typeof setTimeout>;

  return function (this: This, ...args: Args) {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => func.apply(this, args), delay);
  };
}

/**
 * Throttle function
 */
export function throttle<This, Args extends unknown[], Return>(
  func: (this: This, ...args: Args) => Return,
  limit: number
): (this: This, ...args: Args) => void {
  let inThrottle: boolean;

  return function (this: This, ...args: Args) {
    if (!inThrottle) {
      func.apply(this, args);
      inThrottle = true;
      setTimeout(() => (inThrottle = false), limit);
    }
  };
}

/**
 * HTML escaping (XSS prevention)
 */
export function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Generate a unique ID
 */
export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Deep clone an object
 */
export function deepClone<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') return obj;

  if (obj instanceof Date) return new Date(obj.getTime()) as unknown as T;
  if (Array.isArray(obj)) return obj.map((item) => deepClone(item)) as unknown as T;

  const source = obj as Record<string, unknown>;
  const cloned: Record<string, unknown> = {};
  for (const key in source) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      cloned[key] = deepClone(source[key]);
    }
  }
  return cloned as unknown as T;
}

/**
 * Delay function
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
