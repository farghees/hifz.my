// Google Identity Services, loaded on demand (only when /api/config hands us a client id).
// One script tag, one initialize() per page load; the sign-in callback can be swapped without re-initialising.
const SRC = 'https://accounts.google.com/gsi/client'

let loading = null
let initialisedFor = null
let onCredential = () => {}

export function loadGis() {
  if (globalThis.google?.accounts?.id) return Promise.resolve(globalThis.google.accounts.id)
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = SRC
    s.async = true
    s.onload = () => (globalThis.google?.accounts?.id ? resolve(globalThis.google.accounts.id) : reject(new Error('GIS missing')))
    s.onerror = () => reject(new Error('GIS failed to load'))
    document.head.appendChild(s)
  }).catch((err) => {
    loading = null // allow a retry (blocked by an extension, offline, ...)
    document.querySelector(`script[src="${SRC}"]`)?.remove()
    throw err
  })
  return loading
}

/** Initialise once per client id; `callback` receives the Google ID token (a JWT) after the user signs in. */
export function initGis(gid, clientId, callback) {
  onCredential = callback
  if (initialisedFor === clientId) return
  gid.initialize({
    client_id: clientId,
    callback: (resp) => resp?.credential && onCredential(resp.credential),
    auto_select: false,
  })
  initialisedFor = clientId
}
