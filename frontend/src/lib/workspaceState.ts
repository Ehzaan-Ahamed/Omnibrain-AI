const PREFIX = 'omnibrain_ws_';

function buildKey(userId: string | undefined, scope: string): string {
  return `${PREFIX}${userId || 'anon'}_${scope}`;
}

export function loadDraft<T>(userId: string | undefined, scope: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(buildKey(userId, scope));
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) } as T;
  } catch {
    return fallback;
  }
}

export function saveDraft<T>(userId: string | undefined, scope: string, value: T): void {
  try {
    localStorage.setItem(buildKey(userId, scope), JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearDraft(userId: string | undefined, scope: string): void {
  try {
    localStorage.removeItem(buildKey(userId, scope));
  } catch {
    // Ignore
  }
}

export function clearAllWorkspaceDrafts(userId?: string): void {
  try {
    const matchPrefix = userId ? `${PREFIX}${userId}_` : PREFIX;
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(matchPrefix)) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}
