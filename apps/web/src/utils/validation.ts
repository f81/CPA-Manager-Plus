/**
 * Validation utilities
 */

/**
 * Validate URL format
 */
export function isValidUrl(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Validate API base URL
 */
export function isValidApiBase(apiBase: string): boolean {
  if (!apiBase) return false;

  // Allow http/https protocols
  const urlPattern = /^https?:\/\/.+/i;
  return urlPattern.test(apiBase);
}

/**
 * Validate API key format
 */
export function isValidApiKey(key: string): boolean {
  if (!key || key.length < 8) return false;

  // Basic validation: no whitespace
  return !/\s/.test(key);
}

/**
 * Validate API key character set (ASCII printable characters only)
 */
export function isValidApiKeyCharset(key: string): boolean {
  if (!key) return false;
  return /^[\x21-\x7E]+$/.test(key);
}

/**
 * Validate JSON format
 */
export function isValidJson(str: string): boolean {
  try {
    JSON.parse(str);
    return true;
  } catch {
    return false;
  }
}

/**
 * Validate email format
 */
export function isValidEmail(email: string): boolean {
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailPattern.test(email);
}
