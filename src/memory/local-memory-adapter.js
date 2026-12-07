/**
 * Socratest Sprint 06 — Local Philosophical Memory Adapter (§5, §21, §26)
 *
 * Stores authorized local-only philosophical memory in LocalStorage (or an injected/in-memory
 * storage shim for tests and sandboxed previews) without touching the legacy archive key.
 */
import { createDefaultMemoryPreferences } from "./memory-consent.js";

export const LOCAL_MEMORY_STORAGE_KEY = "socratest_philosophical_memory_v1";

export function createInMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

function getSafeStorage(injectedStorage) {
  if (injectedStorage) return injectedStorage;
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Sandboxed iframe fallback
  }
  return createInMemoryStorage();
}

export function createEmptyMemoryStore(accountScope = "local_device") {
  return {
    schemaVersion: "1.0.0",
    accountScope,
    preferences: createDefaultMemoryPreferences({ mode: "off" }),
    consentEvents: [],
    dialogues: [],
    memories: [],
    revisions: [],
    importedIdempotencyKeys: [],
    updatedAt: new Date().toISOString()
  };
}

export class LocalMemoryAdapter {
  constructor(options = {}) {
    this.storageKey = options.storageKey || LOCAL_MEMORY_STORAGE_KEY;
    this.accountScope = options.accountScope || "local_device";
    this.storage = getSafeStorage(options.storage);
  }

  load() {
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return createEmptyMemoryStore(this.accountScope);
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return createEmptyMemoryStore(this.accountScope);
      return {
        ...createEmptyMemoryStore(this.accountScope),
        ...parsed,
        preferences: createDefaultMemoryPreferences(parsed.preferences || {})
      };
    } catch {
      return createEmptyMemoryStore(this.accountScope);
    }
  }

  save(store) {
    const payload = {
      ...store,
      updatedAt: new Date().toISOString()
    };
    this.storage.setItem(this.storageKey, JSON.stringify(payload));
    return payload;
  }

  clear() {
    const empty = createEmptyMemoryStore(this.accountScope);
    this.save(empty);
    return empty;
  }
}
