/**
 * Local storage obfuscation service (reversible)
 * Based on src/utils/secure-storage.js in the original project
 *
 * IMPORTANT: This is not a security boundary; it only provides light obfuscation against casual reading.
 */

import { obfuscateData, deobfuscateData, isObfuscated } from '@/utils/encryption';

interface StorageOptions {
  /**
   * Whether to obfuscate the stored value. This was historically called `encrypt`,
   * but the implementation is reversible obfuscation, not cryptographic security.
   */
  obfuscate?: boolean;
  encrypt?: boolean;
}

class ObfuscatedStorageService {
  /**
   * Store data
   */
  setItem(key: string, value: unknown, options: StorageOptions = {}): void {
    const obfuscate = options.obfuscate ?? options.encrypt ?? true;

    if (value === null || value === undefined) {
      this.removeItem(key);
      return;
    }

    const stringValue = JSON.stringify(value);
    const storedValue = obfuscate ? obfuscateData(stringValue) : stringValue;

    localStorage.setItem(key, storedValue);
  }

  /**
   * Get data
   */
  getItem<T = unknown>(key: string, options: StorageOptions = {}): T | null {
    const obfuscate = options.obfuscate ?? options.encrypt ?? true;

    const raw = localStorage.getItem(key);
    if (raw === null) return null;

    try {
      const decrypted = obfuscate ? deobfuscateData(raw) : raw;
      return JSON.parse(decrypted) as T;
    } catch {
      // JSON parsing failed; try to support legacy plain-string data (non-JSON format)
      try {
        // If encrypted, try decrypting and return the result directly
        if (obfuscate && isObfuscated(raw)) {
          const decrypted = deobfuscateData(raw);
          // If it is still not JSON after decryption, return the raw string
          return decrypted as T;
        }
        // Non-encrypted plain string: return it directly
        return raw as T;
      } catch {
        // Failed completely: return null quietly (avoid console noise)
        return null;
      }
    }
  }

  /**
   * Delete data
   */
  removeItem(key: string): void {
    localStorage.removeItem(key);
  }

  /**
   * Clear all data
   */
  clear(): void {
    localStorage.clear();
  }

  /**
   * Migrate legacy plaintext cache to obfuscated format
   */
  migratePlaintextKeys(keys: string[]): void {
    keys.forEach((key) => {
      const raw = localStorage.getItem(key);
      if (!raw) return;

      // Skip if already obfuscated (v1 or v2) to avoid double obfuscation
      if (isObfuscated(raw)) {
        return;
      }

      let parsed: unknown = raw;
      try {
        parsed = JSON.parse(raw);
      } catch {
        // The original value is not JSON; use the string directly
        parsed = raw;
      }

      try {
        this.setItem(key, parsed);
      } catch (error) {
        console.warn(`Failed to migrate key "${key}":`, error);
      }
    });
  }

  /**
   * Check whether a key exists
   */
  hasItem(key: string): boolean {
    return localStorage.getItem(key) !== null;
  }
}

export const obfuscatedStorage = new ObfuscatedStorageService();
// Backward-compatible alias (historically named "secureStorage").
export const secureStorage = obfuscatedStorage;
