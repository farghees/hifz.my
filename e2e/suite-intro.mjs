// Intro clips before the chapter audio: the reciter's Bismillah before a surah (QDC chapter files omit it) and the
// Ta'awwudh (everyayah.com audhubillah.mp3) before a playlist excerpt that starts after ayah 1.
import { QDC, assert, bismillahSrc, check, clipManifest, clipUrl, expectUrl, go, newPage, poll, reciterList } from './helpers.mjs'

const SHURAIM = 10
const DUSSARY = 97 // his chapter files already open with the Bismillah
const RANGE_PLAYLIST = (items) => ({ v: 2, updatedAt: 1, items, repeat: false, shuffle: false, starterDismissed: true })
const R = (surah, from, to) => ({ id: `r${surah}:${from}-${to}`, kind: 'range', surah, from, to })
// element 0 = chapter audio, element 1 = intro clips (created in this order by the player)
const els = (page) => page.evaluate(() => {
  const [m, p] = window.__audios
  const s = (e) => e && { src: e.src, t: e.currentTime, paused: e.paused }
  return { main: s(m), pre: s(p), lit: document.querySelectorAll('.bismillah.on').length, active: document.querySelector('.ayah.active, .mv.active')?.dataset.n ?? null, title: document.querySelector('.player-title')?.textContent ?? '' }
})
const reciterIds = () => reciterList.map((r) => r.id)
const play = (page, n = 1) => page.getByRole('button', { name: `Main dari ayat ${n}`, exact: true }).first().click()

export default async function run() {
  await check('Bismillah: a surah from ayah 1 first recites the reciter\'s own SELF-HOSTED pre-trimmed clip to its end (no stop timer), header lit, no ayah lit, then the surah continues; the chapter-1 file (1:2) is never loaded', async () => {
    const { page, ctx } = await newPage({ settings: { reciterId: SHURAIM } })
    await go(page, '/surah/67')
    await play(page)
    const clip = clipUrl(SHURAIM)
    assert(clip, 'the build under test has no Bismillah clip for Shuraim: run `npm run build-bismillah` before building')
    const ch1 = await expectUrl(SHURAIM, 1)
    const exp67 = await expectUrl(SHURAIM, 67)
    const during = await poll(async () => { const s = await els(page); return s.pre?.src === clip && !s.pre.paused && s.pre.t > 0.4 ? s : null }, { timeout: 20000, what: 'self-hosted Bismillah clip to play' })
    assert(new URL(during.pre.src).origin === new URL(page.url()).origin, 'the clip is served by our own origin')
    assert(during.main.paused && during.main.t === 0, 'chapter audio waits (paused at 0) while the Bismillah plays')
    assert(during.lit === 1 && during.active === null, `header Bismillah lit (${during.lit}), no ayah lit (${during.active})`)
    assert(during.title === 'Al-Mulk', 'player/lock-screen title still names the surah only: ' + during.title)
    const after = await poll(async () => { const s = await els(page); return !s.main.paused && s.main.t > 0.3 ? s : null }, { timeout: 15000, what: 'hand-over to the chapter audio' })
    assert(after.main.src === exp67, 'chapter audio is the surah file')
    // played to its own end: the element ended by itself ('ended' hands over), not cut short by a timer
    const end = await page.evaluate(() => { const e = window.__audios[1]; return { ended: e.ended, t: e.currentTime, d: e.duration } })
    assert(end.ended || end.t >= end.d - 0.03, `the clip played to its end (t ${end.t}, duration ${end.d})`)
    // "1:2 never sounds": the clip file was cut from before 1:2 opens, and no element was ever pointed at the chapter-1 file
    const v2from = (await (await fetch(`${QDC}/reciters/${SHURAIM}/audio_files?chapter=1&segments=true`)).json()).audio_files[0].verse_timings.find((t) => t.verse_key === '1:2').timestamp_from
    assert(clipManifest[SHURAIM].source.to <= v2from - 100, `clip window ends (${clipManifest[SHURAIM].source.to} ms) well before 1:2 opens (${v2from} ms)`)
    assert(end.d * 1000 <= clipManifest[SHURAIM].durationMs + 60, `the file is no longer than its window (${end.d * 1000} ms)`)
    assert(!(await page.evaluate((u) => window.__audios.some((a) => a.src === u), ch1)), 'no <audio> element ever loaded the chapter-1 file (where 1:2 lives)')
    assert(after.lit === 0 && after.active === '1' && /67:1/.test(after.title), `ayah 1 now lit (${after.active}), title ${after.title}`)
    await ctx.close()
    return `clip ${(end.d).toFixed(2)}s played to its end`
  })

  await check('Bismillah: every offered reciter except Dussary has a self-hosted clip, served as audio/mpeg from our own origin', async () => {
    const ids = reciterIds()
    const missing = ids.filter((id) => id !== DUSSARY && !clipUrl(id))
    assert(!missing.length, `no clip for reciters ${missing} (run \`npm run build-bismillah\`)`)
    assert(!clipUrl(DUSSARY), 'Dussary (97) has none: his files already open with the Bismillah')
    for (const id of ids.filter((i) => i !== DUSSARY)) {
      const r = await fetch(clipUrl(id))
      assert(r.ok && /^audio\/mpeg/.test(r.headers.get('content-type') ?? ''), `${id}: ${r.status} ${r.headers.get('content-type')}`)
      assert((await r.arrayBuffer()).byteLength > 10_000, `${id}: clip is not empty`)
    }
    return `${ids.length - 1} clips`
  })

  for (const [name, routes] of [['the clip file fails to load', [[`**/audio/bismillah/${SHURAIM}.mp3`, (r) => r.abort()]]], ['the manifest is missing', [['**/audio/bismillah/manifest.json', (r) => r.fulfill({ status: 404, body: 'no' })]]]]) {
    await check(`Bismillah: when ${name}, the timed cut from the reciter's chapter-1 file plays instead (fallback), stopping before 1:2`, async () => {
      const { page, ctx } = await newPage({ settings: { reciterId: SHURAIM }, routes })
      await go(page, '/surah/67')
      await play(page)
      const ch1 = await expectUrl(SHURAIM, 1)
      const during = await poll(async () => { const s = await els(page); return s.pre?.src === ch1 && !s.pre.paused && s.pre.t > 0.4 ? s : null }, { timeout: 25000, what: 'timed Bismillah cut to play' })
      assert(during.lit === 1 && during.active === null, 'header Bismillah lit, no ayah lit')
      const after = await poll(async () => { const s = await els(page); return !s.main.paused && s.main.t > 0.3 ? s : null }, { timeout: 15000, what: 'hand-over to the chapter audio' })
      const v2from = (await (await fetch(`${QDC}/reciters/${SHURAIM}/audio_files?chapter=1&segments=true`)).json()).audio_files[0].verse_timings.find((t) => t.verse_key === '1:2').timestamp_from
      assert(after.pre.paused && after.pre.t * 1000 < v2from, `fallback clip stopped before 1:2 opens (${after.pre.t}s vs ${v2from} ms)`)
      assert(after.active === '1', 'ayah 1 lit after the hand-over')
      await ctx.close()
    })
  }

  await check('Bismillah: not before surah 1, surah 9, a mid-surah ayah, with the setting off, or for a reciter whose files already open with it (Dussary)', async () => {
    const cases = [
      ['surah 1', '/surah/1', 1, { reciterId: SHURAIM }],
      ['surah 9', '/surah/9', 1, { reciterId: SHURAIM }],
      ['67:2 (mid-surah jump)', '/surah/67', 2, { reciterId: SHURAIM }],
      ['setting off', '/surah/67', 1, { reciterId: SHURAIM, reciteBismillah: false }],
      ['Dussary (already in his file)', '/surah/67', 1, { reciterId: DUSSARY }],
    ]
    for (const [name, path, n, settings] of cases) {
      const { page, ctx } = await newPage({ settings })
      await go(page, path)
      await play(page, n)
      const s = await poll(async () => { const x = await els(page); return !x.main.paused && x.main.t > 0.2 ? x : null }, { timeout: 25000, what: name + ': chapter audio to play' })
      assert(!s.pre.src || (s.pre.paused && s.pre.t === 0), `${name}: no intro clip played (${s.pre.src}, ${s.pre.t})`)
      assert(s.lit === 0 && s.active === String(n), `${name}: ayah ${n} lit straight away (${s.active})`)
      await ctx.close()
    }
  })

  await check('Bismillah: repeating ayah 1 never re-recites it; "Ulang ayat ini" on 67:1 plays only the ayah', async () => {
    const { page, ctx } = await newPage({ settings: { reciterId: SHURAIM } })
    await go(page, '/surah/67')
    await page.getByRole('button', { name: 'Ulang ayat 1', exact: true }).click()
    const s = await poll(async () => { const x = await els(page); return !x.main.paused && x.main.t > 0.2 ? x : null }, { timeout: 25000, what: 'ayah 1 loop to play' })
    assert(!s.pre.src, 'no Bismillah clip for a repeat-ayah loop')
    await ctx.close()
  })

  await check('Bismillah: playlist whole-surah item and a range from ayah 1 recite it; a range from ayah 2 gets the Ta\'awwudh instead, never the Bismillah', async () => {
    const ch1 = await bismillahSrc(SHURAIM) // the self-hosted clip (or the chapter-1 file where the build has none)
    for (const [name, item, want] of [['whole surah', { id: 's112', kind: 'surah', surah: 112 }, 'bismillah'], ['range 112:1-2', R(112, 1, 2), 'bismillah'], ['range 112:2-3', R(112, 2, 3), 'taawwudh']]) {
      const { page, ctx } = await newPage({ settings: { reciterId: SHURAIM }, playlist: RANGE_PLAYLIST([item]) })
      await go(page, '/playlist')
      await page.getByRole('button', { name: 'Main semua' }).click()
      const s = await poll(async () => { const x = await els(page); return x.pre?.src && !x.pre.paused && x.pre.t > 0.3 ? x : null }, { timeout: 25000, what: name + ' clip to play' })
      assert((s.pre.src === ch1) === (want === 'bismillah'), `${name}: clip ${s.pre.src}, want ${want}`)
      assert(!/:\d/.test(s.title), `${name}: no ayah named in the player while the clip plays (${s.title})`)
      await ctx.close()
    }
  })

  await check('Bismillah: the Settings toggle "Baca Bismillah sebelum surah" is on by default and persists when turned off', async () => {
    const { page, ctx } = await newPage()
    await go(page, '/surah/67')
    await page.getByRole('button', { name: 'Buka tetapan' }).click()
    const sw = page.getByRole('switch', { name: /Baca Bismillah sebelum surah/ })
    assert(await sw.isChecked(), 'on by default')
    await page.locator('label.switch-row', { hasText: 'Baca Bismillah sebelum surah' }).click()
    await page.waitForTimeout(200)
    assert((await page.evaluate(() => JSON.parse(localStorage.getItem('hifz.full.settings.v1')).reciteBismillah)) === false, 'saved as false')
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Buka tetapan' }).click()
    assert(!(await page.getByRole('switch', { name: /Baca Bismillah sebelum surah/ }).isChecked()), 'still off after reload')
    await ctx.close()
  })

  // ============================== Ta'awwudh ==============================
  const AFASY_CLIP = 'https://everyayah.com/data/Alafasy_128kbps/audhubillah.mp3'
  const SHATRI_CLIP = 'https://everyayah.com/data/Abu_Bakr_Ash-Shaatree_128kbps/audhubillah.mp3'

  await check("Ta'awwudh: the clip URLs really serve audio (audio/mpeg), CORS-open, streamed straight from everyayah.com", async () => {
    for (const url of [AFASY_CLIP, SHATRI_CLIP]) {
      const r = await fetch(url, { method: 'HEAD' })
      assert(r.ok && /^audio\/mpeg/.test(r.headers.get('content-type')) && Number(r.headers.get('content-length')) > 50000, `${url}: ${r.status} ${r.headers.get('content-type')} ${r.headers.get('content-length')}`)
      assert(r.headers.get('access-control-allow-origin') === '*', 'CORS header')
    }
  })

  for (const [name, reciterId, clip] of [['fallback (Shuraim has no verified clip of his own -> Afasy\'s)', SHURAIM, AFASY_CLIP], ['own clip (Abu Bakr al-Shatri)', 4, SHATRI_CLIP]]) {
    await check(`Ta'awwudh: a playlist excerpt from 112:2 recites it first - ${name}; lock-screen title = item name, no ayah lit; then the excerpt plays`, async () => {
      const { page, ctx } = await newPage({ settings: { reciterId }, playlist: RANGE_PLAYLIST([R(112, 2, 3)]) })
      await go(page, '/playlist')
      await page.getByRole('button', { name: 'Main semua' }).click()
      const during = await poll(async () => { const x = await els(page); return x.pre?.src === clip && !x.pre.paused && x.pre.t > 0.4 ? x : null }, { timeout: 25000, what: 'Ta\'awwudh clip to play' })
      assert(during.main.paused, 'chapter audio waits (paused, already seeked to the excerpt start)')
      assert(!/:\d/.test(during.title), `no ayah named/lit while the clip plays: ${during.title}`)
      const mt = await page.evaluate(() => navigator.mediaSession?.metadata?.title ?? null)
      assert(mt === null || /Al-Ikhlas 2–3/.test(mt), 'lock-screen title names the item: ' + mt)
      const after = await poll(async () => { const x = await els(page); return !x.main.paused && x.main.t > 0.3 ? x : null }, { timeout: 25000, what: 'hand-over to the excerpt' })
      assert(after.pre.paused, 'clip finished')
      assert(/112:2/.test(after.title), 'ayah 112:2 playing once the excerpt starts: ' + after.title)
      await ctx.close()
    })
  }

  await check("Ta'awwudh: plays once per item start - not again when ayah 2 repeats", async () => {
    const { page, ctx } = await newPage({ settings: { reciterId: SHURAIM, speed: 2, repeat: { mode: 'ayah', count: 2, from: 1, to: 1, loops: 'inf', chapter: null } }, playlist: RANGE_PLAYLIST([R(112, 2, 3)]) })
    await page.addInitScript(() => { window.__preplays = 0; const wrap = () => { const e = window.__audios?.[1]; if (e && !e.__w) { e.__w = true; e.addEventListener('play', () => window.__preplays++) } }; setInterval(wrap, 20) })
    await go(page, '/playlist')
    await page.getByRole('button', { name: 'Main semua' }).click()
    await poll(async () => /112:3/.test((await els(page)).title), { timeout: 40000, what: 'ayah 3 (after ayah 2 played twice)' })
    assert((await page.evaluate(() => window.__preplays)) === 1, 'clip played ' + (await page.evaluate(() => window.__preplays)) + ' times')
    await ctx.close()
  })

  await check("Ta'awwudh: not for whole surahs or ranges from ayah 1, and not with \"Baca Ta'awwuz sebelum petikan\" off", async () => {
    for (const [name, item, settings] of [['whole surah', { id: 's112', kind: 'surah', surah: 112 }, {}], ['range from 1', R(112, 1, 2), {}], ['setting off', R(112, 2, 3), { reciteTaawwudh: false }]]) {
      const { page, ctx } = await newPage({ settings: { reciterId: SHURAIM, ...settings }, playlist: RANGE_PLAYLIST([item]) })
      await go(page, '/playlist')
      await page.getByRole('button', { name: 'Main semua' }).click()
      const s = await poll(async () => { const x = await els(page); return (x.pre?.src && !x.pre.paused && x.pre.t > 0.3) || (!x.main.paused && x.main.t > 0.2) ? x : null }, { timeout: 25000, what: name })
      assert(s.pre?.src !== AFASY_CLIP, name + ': no Ta\'awwudh clip')
      await ctx.close()
    }
  })

  await check("Ta'awwudh: shuffle + repeat: every excerpt start recites it again", async () => {
    const { page, ctx } = await newPage({ settings: { reciterId: SHURAIM, speed: 2 }, playlist: { ...RANGE_PLAYLIST([R(113, 2, 2), R(114, 2, 2)]), repeat: true, shuffle: true } })
    await page.addInitScript(() => { window.__preplays = 0; setInterval(() => { const e = window.__audios?.[1]; if (e && !e.__w) { e.__w = true; e.addEventListener('play', () => window.__preplays++) } }, 20) })
    await go(page, '/playlist')
    await page.getByRole('button', { name: 'Main semua' }).click()
    await poll(async () => (await page.evaluate(() => window.__preplays)) >= 3, { timeout: 90000, every: 100, what: "three excerpt starts, each with its Ta'awwudh" })
    await ctx.close()
  })

  await check("Ta'awwudh: the clip is preloaded into the intro element while the previous item plays", async () => {
    // item 1 (113:1-1) plays the Bismillah through the same element; once item 1's chapter audio plays, the element must
    // already hold item 2's Ta'awwudh (113:1 -> 114:2), loaded and paused at 0
    const { page, ctx } = await newPage({ settings: { reciterId: SHURAIM }, playlist: RANGE_PLAYLIST([R(113, 1, 1), R(114, 2, 2)]) })
    await go(page, '/playlist')
    await page.getByRole('button', { name: 'Main semua' }).click()
    const s = await poll(async () => {
      const x = await els(page)
      const rs = await page.evaluate(() => window.__audios[1].readyState)
      return !x.main.paused && x.main.t > 0.3 && /113:1/.test(x.title) && x.pre.src === AFASY_CLIP && x.pre.paused && x.pre.t === 0 && rs >= 1 ? x : null
    }, { timeout: 40000, what: 'item 1 playing with the Ta\'awwudh already loaded' })
    assert(s.pre.src === AFASY_CLIP, 'preloaded')
    await ctx.close()
  })

  await check("Ta'awwudh: the Settings toggle \"Baca Ta'awwuz sebelum petikan\" is on by default and persists when turned off", async () => {
    const { page, ctx } = await newPage()
    await go(page, '/surah/67')
    await page.getByRole('button', { name: 'Buka tetapan' }).click()
    const row = page.locator('label.switch-row', { hasText: "Baca Ta'awwuz sebelum petikan" })
    assert(await row.getByRole('switch').isChecked(), 'on by default')
    await row.click()
    await page.waitForTimeout(200)
    assert((await page.evaluate(() => JSON.parse(localStorage.getItem('hifz.full.settings.v1')).reciteTaawwudh)) === false, 'saved as false')
    await ctx.close()
  })
}
