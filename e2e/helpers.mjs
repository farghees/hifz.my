// Shared helpers for the e2e suites (see run.mjs).
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASE, launch } from './browser.mjs'
export { BASE }

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const SHOTS = join(ROOT, 'screenshots')
await mkdir(SHOTS, { recursive: true })
export const QDC = 'https://api.qurancdn.com/api/qdc/audio'

export const results = []
export const t0 = Date.now()
const ONLY = process.env.E2E_ONLY ? new RegExp(process.env.E2E_ONLY, 'i') : null
export async function check(name, fn) {
  if (ONLY && !ONLY.test(name)) return
  const s = Date.now()
  try {
    const detail = await fn()
    results.push({ name, ok: true })
    console.log(`PASS  ${name}${detail ? '  -> ' + detail : ''}  (${((Date.now() - s) / 1000).toFixed(1)}s)`)
  } catch (e) {
    results.push({ name, ok: false })
    console.log(`FAIL  ${name}\n      ${String(e.message).split('\n')[0]}`)
  }
}
export const assert = (cond, msg) => { if (!cond) throw new Error(msg) }
export const poll = async (fn, { timeout = 30000, every = 150, what = 'condition' } = {}) => {
  const end = Date.now() + timeout
  let last
  while (Date.now() < end) { last = await fn(); if (last) return last; await new Promise((r) => setTimeout(r, every)) }
  throw new Error(`timed out waiting for ${what}`)
}

export const browser = await launch()
export const consoleErrors = []
// The interface now defaults to English; most suites select by the Malay labels, so every page starts with lang 'ms' seeded in
// the settings. Pass lang: 'en' | 'id' to pick another, or lang: null to seed nothing (a first-time visitor: English).
export async function newPage({ width = 1280, height = 900, settings, routes, perm, playlist, wake, colorScheme, lang = 'ms' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, permissions: perm, colorScheme })
  if (playlist) await ctx.addInitScript((pl) => { if (!localStorage.getItem('hifz.full.playlist.v1')) localStorage.setItem('hifz.full.playlist.v1', JSON.stringify(pl)) }, playlist)
  if (wake) await ctx.addInitScript((idle) => {
    globalThis.__hifzWakeIdleMs = idle
    window.__wl = { req: 0, rel: 0, sentinels: [] }
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
      const s = { released: false, ls: [], addEventListener(t, f) { this.ls.push(f) }, async release() { if (!s.released) { s.released = true; window.__wl.rel++ } }, drop() { s.released = true; s.ls.forEach((f) => f()) } }
      window.__wl.req++; window.__wl.sentinels.push(s); return s } } })
  }, wake)
  await ctx.addInitScript((s) => {
    if (s && !localStorage.getItem('hifz.full.settings.v1')) localStorage.setItem('hifz.full.settings.v1', JSON.stringify(s))
    // capture <audio> instances created with `new Audio()` so tests can inspect them
    const Orig = window.Audio
    window.__audios = []
    window.Audio = function (...a) { const el = new Orig(...a); window.__audios.push(el); return el }
    window.Audio.prototype = Orig.prototype
  }, lang || settings ? { ...(lang ? { lang } : {}), ...settings } : null)
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to load resource/.test(m.text())) consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push('PAGEERROR ' + e.message))
  for (const [pattern, handler] of routes ?? []) await page.route(pattern, handler)
  return { ctx, page }
}
export const audioState = (page) => page.evaluate(() => {
  const a = window.__audios.find((x) => x.src) ?? window.__audios[0]
  return a ? { src: a.src, t: a.currentTime, paused: a.paused, rate: a.playbackRate, dur: a.duration } : null
})
export const activeAyah = (page) => page.evaluate(() => document.querySelector('.ayah.active, .mv.active')?.dataset.n ?? null)
export const go = async (page, path) => { await page.goto(BASE + path, { waitUntil: 'networkidle' }); await page.waitForSelector('.ayah, .mv, .surah-card, .juz-card, .notfound, .pl, .pl-empty, .bm-list, .empty, .contributors', { timeout: 15000 }) }

// ---------- expected audio URLs straight from the API (not from the app) ----------
export const expectUrl = async (rid, ch) => (await (await fetch(`${QDC}/reciters/${rid}/audio_files?chapter=${ch}&segments=true`)).json()).audio_files[0].audio_url
// ---------- self-hosted Bismillah clips (public/audio/bismillah: `npm run build-bismillah`; the mp3s are gitignored) ----------
export const CLIP_DIR = `${BASE}/audio/bismillah`
/** { reciterId: { file, durationMs, source: { reciterId, from, to } } } as served by the build under test ({} when none). */
export const clipManifest = await (async () => {
  try { const r = await fetch(`${CLIP_DIR}/manifest.json`); return r.ok ? (await r.json()).clips ?? {} : {} } catch { return {} }
})()
/** URL of the self-hosted Bismillah clip of a reciter, or null when the manifest does not list one. */
export const clipUrl = (rid) => (clipManifest[rid] ? `${CLIP_DIR}/${clipManifest[rid].file}` : null)
/** What the player is expected to load for the Bismillah: the self-hosted clip when there is one, else the chapter-1 file. */
export const bismillahSrc = async (rid) => clipUrl(rid) ?? expectUrl(rid, 1)

export const reciterList = (await (await fetch(`${QDC}/reciters?locale=en`)).json()).reciters


export const AFASY = 7

/** Wait until `selector` matches exactly n elements (long lists render progressively). */
export const waitCount = (page, selector, n, timeout = 15000) =>
  page.waitForFunction(([sel, want]) => document.querySelectorAll(sel).length === want, [selector, n], { timeout })
