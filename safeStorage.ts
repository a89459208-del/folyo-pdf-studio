/**
 * Safe localStorage helpers that never crash on restricted or low-quota
 * Android 4.4.4 WebViews.
 */
export function safeGetStorage(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSetStorage(key: string, value: string): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safeGetJson<T>(key: string, fallback: T): T {
  const raw = safeGetStorage(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function safeSetJson<T>(key: string, value: T): boolean {
  try {
    return safeSetStorage(key, JSON.stringify(value));
  } catch {
    return false;
  }
}
