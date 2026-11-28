// localStorage wrapper that never throws (private mode, blocked storage, quota, SSR/tests).
export function safeStorage() {
  try {
    const s = globalThis.localStorage
    if (!s) return null
    const k = '__hifz_probe__'
    s.setItem(k, '1')
    s.removeItem(k)
    return s
  } catch {
    return null
  }
}

export function readJson(key, fallback, storage = safeStorage()) {
  try {
    const raw = storage?.getItem(key)
    return raw == null ? fallback : JSON.parse(raw)
  } catch {
    return fallback
  }
}

export function writeJson(key, value, storage = safeStorage()) {
  try {
    storage?.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function sessionGet(key) {
  try { const raw = globalThis.sessionStorage?.getItem(key); return raw ? JSON.parse(raw) : null } catch { return null }
}
export function sessionSet(key, value) {
  try { globalThis.sessionStorage?.setItem(key, JSON.stringify(value)) } catch { /* quota: memory cache still works */ }
}
