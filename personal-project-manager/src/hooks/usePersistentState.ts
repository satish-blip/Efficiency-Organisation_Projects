import { useEffect, useState } from 'react';

/** useState persisted to LocalStorage (for view preferences such as filters and zoom). */
export function usePersistentState<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(`orbit:ui:${key}`);
      if (!raw) return initial;
      const parsed = JSON.parse(raw) as T;
      const isPlainObject = (x: unknown) => typeof x === 'object' && x !== null && !Array.isArray(x);
      return isPlainObject(initial) && isPlainObject(parsed) ? ({ ...initial, ...parsed } as T) : parsed;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(`orbit:ui:${key}`, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  }, [key, value]);
  return [value, setValue];
}
