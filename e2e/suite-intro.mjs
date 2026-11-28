// Intro clips before the chapter audio: the reciter's own Bismillah before a surah (QDC chapter files omit it).
import { assert, check, expectUrl, go, newPage, poll } from './helpers.mjs'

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
    assert(after.pre.paused && after.pre.t < 3.2, `clip stopped at the end of the Bismillah (${after.pre.t}s, Shuraim: 2.75s), never into 1:2`)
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

  await check('Bismillah: playlist whole-surah item and a range from ayah 1 recite it; a range from ayah 2 does not', async () => {
    for (const [name, item, wantClip] of [['whole surah', { id: 's112', kind: 'surah', surah: 112 }, true], ['range 112:1-2', R(112, 1, 2), true], ['range 112:2-3', R(112, 2, 3), false]]) {
      const { page, ctx } = await newPage({ settings: { reciterId: SHURAIM }, playlist: RANGE_PLAYLIST([item]) })
      await go(page, '/playlist')
      await page.getByRole('button', { name: 'Main semua' }).click()
      const s = await poll(async () => { const x = await els(page); return (x.pre?.src && !x.pre.paused && x.pre.t > 0.3) || (!x.main.paused && x.main.t > 0.2) ? x : null }, { timeout: 25000, what: name + ' to start' })
      assert(Boolean(s.pre?.src && !s.pre.paused) === wantClip, `${name}: clip playing = ${Boolean(s.pre?.src && !s.pre.paused)}, want ${wantClip}`)
      if (wantClip) assert(s.lit === 0 && s.active === null, `${name}: no ayah lit during the Bismillah`)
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
}
