// Intro clips before the chapter audio: the reciter's Bismillah before a surah (QDC chapter files omit it) and the
// Ta'awwudh (everyayah.com audhubillah.mp3) before a playlist excerpt that starts after ayah 1.
import { QDC, assert, check, expectUrl, go, newPage, poll } from './helpers.mjs'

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
const play = (page, n = 1) => page.getByRole('button', { name: `Main dari ayat ${n}`, exact: true }).first().click()

export default async function run() {
  await check('Bismillah: a surah from ayah 1 first recites the reciter\'s own Bismillah (chapter-1 file), header lit, no ayah lit, then the surah continues', async () => {
    const { page, ctx } = await newPage({ settings: { reciterId: SHURAIM } })
    await go(page, '/surah/67')
    await play(page)
    const exp1 = await expectUrl(SHURAIM, 1)
    const exp67 = await expectUrl(SHURAIM, 67)
    const during = await poll(async () => { const s = await els(page); return s.pre?.src === exp1 && !s.pre.paused && s.pre.t > 0.4 ? s : null }, { timeout: 20000, what: 'Bismillah clip to play' })
    assert(during.main.paused && during.main.t === 0, 'chapter audio waits (paused at 0) while the Bismillah plays')
    assert(during.lit === 1 && during.active === null, `header Bismillah lit (${during.lit}), no ayah lit (${during.active})`)
    assert(during.title === 'Al-Mulk', 'player/lock-screen title still names the surah only: ' + during.title)
    const after = await poll(async () => { const s = await els(page); return !s.main.paused && s.main.t > 0.3 ? s : null }, { timeout: 15000, what: 'hand-over to the chapter audio' })
    assert(after.main.src === exp67, 'chapter audio is the surah file')
    // 1:2 opens at 2751 ms and its attack ("Al-hamdu") is audible within ~20 ms of that: the clip element must be stopped
    // BEFORE it (the old end-of-clip at 2751 ms + the 25 ms stop timer played 2-22 ms of it)
    const v2from = (await (await fetch(`${QDC}/reciters/${SHURAIM}/audio_files?chapter=1&segments=true`)).json()).audio_files[0].verse_timings.find((t) => t.verse_key === '1:2').timestamp_from
    assert(after.pre.paused && after.pre.t * 1000 < v2from, `clip stopped before 1:2 opens (${after.pre.t}s vs ${v2from} ms), never into the next ayah`)
    assert(after.lit === 0 && after.active === '1' && /67:1/.test(after.title), `ayah 1 now lit (${after.active}), title ${after.title}`)
    await ctx.close()
    return `clip ended at ${after.pre.t.toFixed(2)}s`
  })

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
    const ch1 = await expectUrl(SHURAIM, 1)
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
