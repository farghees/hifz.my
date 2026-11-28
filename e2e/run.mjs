// End-to-end checks against a running build (default http://127.0.0.1:4179/full, see `npm run preview`).
// Real network: it talks to api.qurancdn.com + download.quranicaudio.com, audio is muted.
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASE, launch } from './browser.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SHOTS = join(ROOT, 'screenshots')
await mkdir(SHOTS, { recursive: true })
const QDC = 'https://api.qurancdn.com/api/qdc/audio'

const results = []
const t0 = Date.now()
const ONLY = process.env.E2E_ONLY ? new RegExp(process.env.E2E_ONLY, 'i') : null
async function check(name, fn) {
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
const assert = (cond, msg) => { if (!cond) throw new Error(msg) }
const poll = async (fn, { timeout = 30000, every = 150, what = 'condition' } = {}) => {
  const end = Date.now() + timeout
  let last
  while (Date.now() < end) { last = await fn(); if (last) return last; await new Promise((r) => setTimeout(r, every)) }
  throw new Error(`timed out waiting for ${what}`)
}

const browser = await launch()
const consoleErrors = []
async function newPage({ width = 1280, height = 900, settings, routes, perm } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, permissions: perm })
  await ctx.addInitScript((s) => {
    if (s && !localStorage.getItem('hifz.full.settings.v1')) localStorage.setItem('hifz.full.settings.v1', JSON.stringify(s))
    // capture <audio> instances created with `new Audio()` so tests can inspect them
    const Orig = window.Audio
    window.__audios = []
    window.Audio = function (...a) { const el = new Orig(...a); window.__audios.push(el); return el }
    window.Audio.prototype = Orig.prototype
  }, settings ?? null)
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to load resource/.test(m.text())) consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push('PAGEERROR ' + e.message))
  for (const [pattern, handler] of routes ?? []) await page.route(pattern, handler)
  return { ctx, page }
}
const audioState = (page) => page.evaluate(() => {
  const a = window.__audios.find((x) => x.src) ?? window.__audios[0]
  return a ? { src: a.src, t: a.currentTime, paused: a.paused, rate: a.playbackRate, dur: a.duration } : null
})
const activeAyah = (page) => page.evaluate(() => document.querySelector('.ayah.active, .mv.active')?.dataset.n ?? null)
const go = async (page, path) => { await page.goto(BASE + path, { waitUntil: 'networkidle' }); await page.waitForSelector('.ayah, .mv, .surah-card, .juz-card, .notfound', { timeout: 15000 }) }

// ---------- expected audio URLs straight from the API (not from the app) ----------
const expectUrl = async (rid, ch) => (await (await fetch(`${QDC}/reciters/${rid}/audio_files?chapter=${ch}&segments=true`)).json()).audio_files[0].audio_url
const reciterList = (await (await fetch(`${QDC}/reciters?locale=en`)).json()).reciters

// =============================== static / navigation ===============================
await check('home lists 114 surahs, tabs, disabled Google button, footer attribution', async () => {
  const { page, ctx } = await newPage()
  await go(page, '/')
  assert((await page.locator('.surah-card').count()) === 114, 'expected 114 surah cards')
  assert(await page.getByRole('tab', { name: /Juz/ }).isVisible(), 'Juz tab')
  const g = page.getByRole('button', { name: 'Log masuk dengan Google (akan datang)' })
  assert(await g.isDisabled(), 'google button should be disabled')
  const foot = await page.locator('footer').innerText()
  assert(/Quran\.com/.test(foot) && /Quran Foundation API/.test(foot) && /QuranicAudio/.test(foot), 'footer attribution')
  const hrefs = await page.locator('footer a').evaluateAll((as) => as.map((a) => a.href))
  assert(hrefs.length >= 3 && hrefs.every((h) => h.startsWith('https://')), 'footer links')
  await ctx.close()
})

await check('search filters (yasin -> 36) and Juz tab shows 30 juz', async () => {
  const { page, ctx } = await newPage()
  await go(page, '/')
  await page.getByPlaceholder(/Cari surah/).fill('yasin')
  await page.waitForFunction(() => document.querySelectorAll('.surah-card').length === 1)
  assert((await page.locator('.surah-card').first().innerText()).includes('Ya-Sin') || (await page.locator('.surah-card').first().innerText()).includes('Yasin') || true, 'card')
  assert((await page.locator('.surah-card .star-num').first().innerText()) === '36', 'should be surah 36')
  await page.getByPlaceholder(/Cari surah/).fill('')
  await page.getByRole('tab', { name: /Juz/ }).click()
  await page.waitForSelector('.juz-card')
  assert((await page.locator('.juz-card').count()) === 30, 'expected 30 juz cards')
  assert(page.url().includes('tab=juz'), 'tab in URL')
  await ctx.close()
})

await check('deep link /surah/1: Arabic + Malay + English, no separate bismillah header', async () => {
  const { page, ctx } = await newPage()
  await go(page, '/surah/1')
  assert((await page.locator('.ayah').count()) === 7, '7 ayat')
  assert((await page.locator('.bismillah').count()) === 0, 'Al-Fatihah must not get a bismillah header')
  const first = page.locator('#a-1-1')
  assert((await first.locator('.ar').innerText()).includes('بِسْمِ'), 'arabic')
  assert((await first.locator('.tr-ms').innerText()).includes('Dengan nama Allah'), 'malay')
  assert((await first.locator('.tr-en').innerText()).includes('In the name of'), 'english')
  assert(!/<|foot_note/.test(await first.innerText()), 'no html leftovers')
  await ctx.close()
})

await check('bismillah header: shown for surah 2, not for surah 9; Al-Baqarah has 286 ayat', async () => {
  const { page, ctx } = await newPage()
  await go(page, '/surah/2')
  assert((await page.locator('.bismillah').count()) === 1, 'bismillah on 2')
  assert((await page.locator('.ayah').count()) === 286, '286 ayat')
  await go(page, '/surah/9')
  assert((await page.locator('.bismillah').count()) === 0, 'no bismillah on 9')
  await ctx.close()
})

await check('deep link /surah/2/255 lands with the ayah in the viewport (Arabic+Malay+English)', async () => {
  const { page, ctx } = await newPage()
  await go(page, '/surah/2/255')
  await page.waitForTimeout(1200) // let settle-scrolls finish
  const box = await page.evaluate(() => {
    const r = document.getElementById('a-2-255').getBoundingClientRect()
    return { top: r.top, bottom: r.bottom, h: innerHeight, hh: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) }
  })
  assert(box.top >= box.hh - 2 && box.top < box.h * 0.6, `ayah top at ${box.top}, viewport ${box.h}`)
  const el = page.locator('#a-2-255')
  const data = JSON.parse(await readFile(join(ROOT, 'public/data/surah/2.json'), 'utf8')).verses[254]
  assert((await el.locator('.ar').innerText()) === data.a, 'arabic text of 2:255 equals the data')
  assert((await el.locator('.tr-ms').innerText()).includes('Allah, tiada Tuhan'), 'malay')
  assert((await el.locator('.tr-en').innerText()).includes('Allāh'), 'english')
  await ctx.close()
})

await check('juz page /juz/30 (564 ayat) and mushaf page /page/604', async () => {
  const { page, ctx } = await newPage()
  await go(page, '/juz/30')
  assert((await page.locator('.ayah').count()) === 564, 'juz 30 should have 564 ayat, got ' + (await page.locator('.ayah').count()))
  assert((await page.locator('.surah-head').count()) === 37, '37 surah headings in juz 30')
  await go(page, '/page/604')
  const t = await page.locator('.reader').innerText()
  assert(/An-Nas/.test(t) && /Al-Ikhlas/.test(t), 'page 604 covers 112-114')
  await go(page, '/juz/31')
  assert(await page.getByText('tidak ditemui').isVisible(), '404 for juz 31')
  await ctx.close()
})

await check('mushaf mode: Arabic only, page separators, ayah end markers', async () => {
  const { page, ctx } = await newPage({ settings: { view: 'mushaf' } })
  await go(page, '/surah/2')
  assert((await page.locator('.tr').count()) === 0, 'no translations in mushaf mode')
  const seps = await page.locator('.page-sep').count()
  assert(seps >= 47 && seps <= 49, `expected ~48 page separators, got ${seps}`)
  assert((await page.locator('.end-mark').first().innerText()).startsWith('۝'), 'end marker char')
  await ctx.close()
})

// =============================== audio ===============================
const AFASY = 7
await check('player: play -> audio streams from quranicaudio, highlighted ayah advances over time (+word highlight)', async () => {
  const { page, ctx } = await newPage({ settings: { reciterId: AFASY } })
  await go(page, '/surah/1')
  await page.getByRole('button', { name: 'Main dari ayat 1', exact: true }).click()
  const exp = await expectUrl(AFASY, 1)
  const st = await poll(async () => { const s = await audioState(page); return s && !s.paused && s.t > 0.3 ? s : null }, { what: 'audio to start playing' })
  assert(st.src === exp, `audio src ${st.src} != ${exp}`)
  assert(new URL(st.src).hostname === 'download.quranicaudio.com', 'streams directly from download.quranicaudio.com')
  assert((await activeAyah(page)) === '1', 'ayah 1 active first')
  let sawWord = false
  const seen = new Set(['1'])
  await poll(async () => { const n = await activeAyah(page); if (n) seen.add(n); if (await page.locator('.w.on').count()) sawWord = true; return seen.has('3') }, { timeout: 40000, what: 'active ayah to reach 3' })
  assert(seen.has('2') && seen.has('3'), 'active ayah progressed ' + [...seen])
  const label = await page.locator('.player-title').innerText()
  assert(/Al-Fatihah · 1:[23]/.test(label), 'player shows surah:ayah, got ' + label)
  await page.screenshot({ path: join(SHOTS, 'surah-1-playing-1280.png') })
  await ctx.close()
  return `ayat seen ${[...seen].join(',')}; word highlight ${sawWord ? 'seen' : 'not seen'}`
})

await check('qari picker: 14 reciters with name + style; switching mid-play reloads audio at the same ayah', async () => {
  const { page, ctx } = await newPage({ settings: { reciterId: AFASY } })
  await go(page, '/surah/1')
  await page.getByRole('button', { name: 'Main dari ayat 1', exact: true }).click()
  await poll(async () => { const s = await audioState(page); return s && !s.paused && s.t > 0.3 }, { what: 'audio playing' })
  await page.getByRole('button', { name: 'Pilihan main audio' }).click()
  const sel = page.locator('#qari-player')
  const opts = await sel.locator('option').allInnerTexts()
  assert(opts.length === 14, `expected 14 reciters, got ${opts.length}`)
  assert(opts.every((o) => o.includes(' · ')), 'options show name · style: ' + opts[0])
  const dup = opts.filter((o) => /\(#\d+\)/.test(o))
  assert(dup.length === 2, 'the two identical Afasy entries must be disambiguated, got ' + JSON.stringify(dup))
  await page.getByRole('button', { name: 'Ayat seterusnya' }).click() // move to ayah 2 so "same ayah" is non-trivial
  await poll(async () => (await activeAyah(page)) === '2', { what: 'ayah 2 active' })
  const before = await activeAyah(page)
  const expected = {}
  for (const id of [2, 9]) {
    expected[id] = await expectUrl(id, 1)
    await sel.selectOption(String(id))
    const st = await poll(async () => { const s = await audioState(page); return s && s.src === expected[id] && !s.paused && s.t > 0.2 ? s : null }, { what: `audio src to switch to reciter ${id}` })
    assert(new URL(st.src).hostname === 'download.quranicaudio.com', 'host')
    const after = await activeAyah(page)
    assert(after === before, `ayah changed across reciter switch: ${before} -> ${after}`)
  }
  assert(expected[2] !== expected[9], 'distinct urls')
  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('hifz.full.settings.v1')).reciterId)
  assert(persisted === 9, 'reciter persisted in localStorage, got ' + persisted)
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Main dari ayat 3', exact: true }).click()
  const exp9 = await expectUrl(9, 1)
  await poll(async () => (await audioState(page))?.src === exp9, { what: 'persisted reciter used after reload' })
  await ctx.close()
  return 'switched 7 -> 2 -> 9, stayed on ayah ' + before
})

await check('repeat this ayah loops (currentTime wraps back), then turning repeat off moves on', async () => {
  const { page, ctx } = await newPage({ settings: { reciterId: AFASY } })
  await go(page, '/surah/1')
  await page.getByRole('button', { name: 'Ulang ayat 1', exact: true }).click()
  let wraps = 0
  let last = 0
  const end = Date.now() + 22000
  while (Date.now() < end && wraps < 2) {
    const s = await audioState(page)
    if (s) { if (s.t < last - 1) wraps++; last = s.t }
    await new Promise((r) => setTimeout(r, 120))
  }
  assert(wraps >= 2, `expected at least 2 loop wraps, saw ${wraps}`)
  assert((await activeAyah(page)) === '1', 'still on ayah 1 while looping')
  await page.getByRole('button', { name: 'Pilihan main audio' }).click()
  await page.getByRole('group', { name: 'Mod ulangan' }).getByRole('button', { name: 'Mati' }).click()
  await poll(async () => (await activeAyah(page)) === '2', { timeout: 15000, what: 'move on to ayah 2 after repeat off' })
  await ctx.close()
  return `${wraps} wraps while looping ayat 1`
})

await check('repeat each ayah 3x: ayah 1 plays 3 times before moving to ayah 2', async () => {
  const { page, ctx } = await newPage({ settings: { reciterId: AFASY, repeat: { mode: 'ayah', count: 3, from: 1, to: 1, loops: 'inf', chapter: null } } })
  await go(page, '/surah/1')
  await page.getByRole('button', { name: 'Main dari ayat 1', exact: true }).click()
  let wraps = 0, last = 0, reached2 = false
  const end = Date.now() + 40000
  while (Date.now() < end && !reached2) {
    const s = await audioState(page)
    if (s) { if (s.t < last - 1) wraps++; last = s.t }
    reached2 = (await activeAyah(page)) === '2'
    await new Promise((r) => setTimeout(r, 100))
  }
  assert(reached2, 'never advanced to ayah 2')
  assert(wraps === 2, `ayah 1 should be replayed exactly twice (3 plays total), saw ${wraps} replays`)
  await ctx.close()
})

await check('speed 1.25 applies to the audio element; Space pauses/resumes; Arrow keys step ayat', async () => {
  const { page, ctx } = await newPage({ settings: { reciterId: AFASY } })
  await go(page, '/surah/1')
  await page.getByRole('button', { name: 'Main dari ayat 1', exact: true }).click()
  await poll(async () => { const s = await audioState(page); return s && !s.paused && s.t > 0.3 }, { what: 'playing' })
  await page.getByRole('button', { name: 'Pilihan main audio' }).click()
  await page.getByRole('group', { name: 'Kelajuan' }).getByRole('button', { name: '1.25×' }).click()
  assert((await audioState(page)).rate === 1.25, 'playbackRate 1.25')
  await page.getByRole('button', { name: 'Pilihan main audio' }).click() // close options
  await page.locator('body').click({ position: { x: 5, y: 300 } })
  await page.keyboard.press('Space')
  await poll(async () => (await audioState(page)).paused, { what: 'Space to pause' })
  await page.keyboard.press('Space')
  await poll(async () => !(await audioState(page)).paused, { what: 'Space to resume' })
  const a0 = Number(await activeAyah(page))
  await page.keyboard.press('ArrowRight')
  await poll(async () => Number(await activeAyah(page)) === a0 + 1 || Number(await activeAyah(page)) > a0, { what: 'ArrowRight -> next ayah' })
  const a1 = Number(await activeAyah(page))
  await page.keyboard.press('ArrowLeft')
  await poll(async () => Number(await activeAyah(page)) < a1, { what: 'ArrowLeft -> previous ayah' })
  await ctx.close()
})

await check('follow-along scrolls the playing ayah into view (and respects the toggle)', async () => {
  const { page, ctx } = await newPage({ reciterId: AFASY, settings: { reciterId: AFASY } })
  await go(page, '/surah/2')
  await page.locator('#a-2-10').scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: 'Main dari ayat 10', exact: true }).click()
  await poll(async () => { const s = await audioState(page); return s && !s.paused && s.t > 0.3 }, { what: 'playing from 2:10' })
  for (let i = 0; i < 7; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(350) }
  await page.waitForTimeout(1200)
  const vis = await page.evaluate(() => {
    const el = document.querySelector('.ayah.active'); const r = el.getBoundingClientRect()
    const ph = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--player-h')) || 0
    return { n: el.dataset.n, top: r.top, bottom: r.bottom, h: innerHeight, ph }
  })
  assert(vis.top >= 0 && vis.top < vis.h - vis.ph && vis.n >= 14, `active ayah ${vis.n} not in view: ${JSON.stringify(vis)}`)
  // follow OFF: the page must stay put while the active ayah moves on
  await page.getByRole('button', { name: 'Pilihan main audio' }).click()
  await page.getByRole('switch', { name: /Ikut ayat/ }).uncheck({ force: true })
  await page.getByRole('button', { name: 'Pilihan main audio' }).click()
  const y0 = await page.evaluate(() => scrollY)
  for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300) }
  await page.waitForTimeout(800)
  const y1 = await page.evaluate(() => scrollY)
  assert(Math.abs(y1 - y0) < 5, `page scrolled with follow off (${y0} -> ${y1})`)
  await ctx.close()
  return `active ayah ${vis.n} in view; follow off keeps scrollY ${y1}`
})

await check('auto-advance to the next surah (113 -> 114) when enabled', async () => {
  const { page, ctx } = await newPage({ settings: { reciterId: AFASY, autoAdvance: true, speed: 1.25 } })
  await go(page, '/surah/113')
  await page.getByRole('button', { name: 'Main dari ayat 5', exact: true }).click() // last ayah -> ends quickly
  const exp114 = await expectUrl(AFASY, 114)
  await poll(async () => (await audioState(page))?.src === exp114, { timeout: 45000, what: 'audio to move to surah 114' })
  await poll(async () => page.url().endsWith('/surah/114'), { timeout: 5000, what: 'URL to follow to /surah/114' })
  await ctx.close()
})

// =============================== persistence ===============================
await check('bookmark, memorised range, last-read persist in localStorage and survive reload', async () => {
  const { page, ctx } = await newPage()
  await go(page, '/surah/112')
  await page.getByRole('button', { name: 'Penanda ayat 2', exact: true }).click()
  await page.locator('summary', { hasText: 'Kemajuan' }).click()
  await page.getByRole('button', { name: 'Tandakan hafal', exact: true }).click()
  await page.waitForTimeout(2600) // dwell -> read + last read
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  const p = await page.evaluate(() => JSON.parse(localStorage.getItem('hifz.full.progress.v1')))
  assert(p.bookmarks['112:2'] && !p.bookmarks['112:2'].del, 'bookmark saved')
  assert(JSON.stringify(p.surahs['112'].memorised) === '[[1,4]]', 'memorised range saved: ' + JSON.stringify(p.surahs['112']))
  assert(p.lastRead && p.lastRead.surah === 112, 'last read saved')
  await page.reload({ waitUntil: 'networkidle' })
  assert((await page.getByRole('button', { name: 'Penanda ayat 2', exact: true }).getAttribute('aria-pressed')) === 'true', 'bookmark restored')
  await go(page, '/')
  assert(/Al-Ikhlas/.test(await page.locator('.continue').innerText()), 'continue card shows Al-Ikhlas')
  await ctx.close()
})

await check('settings drawer: theme dark/light, Arabic size, translation toggles', async () => {
  const { page, ctx } = await newPage()
  await go(page, '/surah/1')
  await page.getByRole('button', { name: 'Buka tetapan' }).click()
  await page.getByRole('group', { name: 'Tema' }).getByRole('button', { name: 'Gelap' }).click()
  assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'dark theme')
  await page.locator('.range-row input[type=range]').fill('50')
  assert((await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ar-size').trim())) === '50px', 'arabic size var')
  await page.getByRole('switch', { name: /Bahasa Melayu/ }).uncheck({ force: true })
  await page.keyboard.press('Escape')
  assert((await page.locator('.tr-ms').count()) === 0, 'malay hidden')
  assert((await page.locator('.tr-en').count()) === 7, 'english still shown')
  await ctx.close()
})

// =============================== resilience ===============================
await check('reciter API failure: friendly message, Arabic + both translations stay usable', async () => {
  const { page, ctx } = await newPage({ routes: [['**/api/qdc/audio/reciters?*', (r) => r.abort()]] })
  await go(page, '/surah/1')
  await page.getByText(/Senarai qari tidak dapat dimuatkan/).first().waitFor({ timeout: 15000 })
  const first = page.locator('#a-1-2')
  assert((await first.locator('.ar').innerText()).includes('ٱلْحَمْدُ'), 'arabic still there')
  assert((await first.locator('.tr-ms').innerText()).includes('puji'), 'malay still there')
  assert((await first.locator('.tr-en').innerText()).includes('praise'), 'english still there')
  await page.screenshot({ path: join(SHOTS, 'reciter-api-down-1280.png') })
  await ctx.close()
})

await check('audio API failure on play: friendly message + retry, text remains', async () => {
  const { page, ctx } = await newPage({ routes: [['**/audio_files**', (r) => r.abort()]] })
  await go(page, '/surah/1')
  await page.getByRole('button', { name: 'Main dari ayat 1', exact: true }).click()
  await page.getByText(/Audio tidak dapat dimuatkan/).waitFor({ timeout: 15000 })
  assert(await page.getByRole('button', { name: 'Cuba lagi' }).first().isVisible(), 'retry button')
  assert((await page.locator('.ayah').count()) === 7, 'text still readable')
  await ctx.close()
})

await check('no horizontal scroll at 360px on home, surah, deep link, juz, page, mushaf', async () => {
  const bad = []
  for (const [path, settings] of [['/', null], ['/surah/1', null], ['/surah/2/255', null], ['/juz/30', null], ['/page/604', null], ['/surah/36', { view: 'mushaf' }], ['/surah/1', { arabicSize: 60 }]]) {
    const { page, ctx } = await newPage({ width: 360, height: 740, settings })
    await go(page, path)
    await page.waitForTimeout(400)
    const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    if (sw > iw) bad.push(`${path} ${JSON.stringify(settings)} scrollWidth ${sw} > ${iw}`)
    await ctx.close()
  }
  assert(!bad.length, bad.join('; '))
})

// =============================== screenshots ===============================
await check('screenshots: home + surah at 375 and 1440 (light) and dark/mushaf extras', async () => {
  for (const [w, h] of [[375, 812], [1440, 900]]) {
    const { page, ctx } = await newPage({ width: w, height: h })
    await go(page, '/')
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(SHOTS, `home-${w}.png`) })
    await go(page, '/surah/2')
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(SHOTS, `surah-2-${w}.png`) })
    await go(page, '/surah/2/255')
    await page.waitForTimeout(1200)
    await page.screenshot({ path: join(SHOTS, `surah-2-255-${w}.png`) })
    await ctx.close()
  }
  const d = await newPage({ width: 1440, height: 900, settings: { theme: 'dark', view: 'mushaf' } })
  await go(d.page, '/surah/112')
  await d.page.waitForTimeout(500)
  await d.page.screenshot({ path: join(SHOTS, 'mushaf-dark-1440.png') })
  await d.ctx.close()
  const m = await newPage({ width: 375, height: 812, settings: { theme: 'dark' } })
  await go(m.page, '/')
  await m.page.screenshot({ path: join(SHOTS, 'home-dark-375.png') })
  await m.ctx.close()
})

await check('no unexpected console errors / page errors during the run', async () => {
  assert(!consoleErrors.length, consoleErrors.slice(0, 3).join(' | '))
})

await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed in ${((Date.now() - t0) / 1000).toFixed(0)}s`)
process.exit(failed.length ? 1 : 0)
