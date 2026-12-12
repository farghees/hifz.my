// Tap-to-hear (quran.com word-by-word clips) and colour-coded tajweed.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { splitQpc } from '../src/lib/qpc.js'
import { AFASY, ROOT, SHOTS, assert, audioState, check, go, newPage, poll } from './helpers.mjs'

const verses = async (s) => JSON.parse(await readFile(join(ROOT, `public/data/surah/${s}.json`), 'utf8')).verses
const WBW = /^https:\/\/audio\.qurancdn\.com\/wbw\/(\d{3}_\d{3}_\d{3})\.mp3$/
const openSettings = (page) => page.getByRole('button', { name: 'Buka tetapan' }).click()
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('hifz.full.settings.v1') || '{}'))
/** Collect wbw + tajweed requests of a page. */
function watch(page) {
  const seen = { wbw: [], tajweed: [] }
  page.on('request', (r) => {
    const m = WBW.exec(r.url())
    if (m) seen.wbw.push(m[1])
    if (/\/data\/tajweed\/\d+\.json$/.test(r.url())) seen.tajweed.push(r.url().split('/').pop())
  })
  return seen
}
const tapWord = (page, sel, i) => page.locator(`${sel} .w[data-w="${i}"]`).click()

export default async function run() {
  await check('tajweed: OFF by default - no colours, no tajweed data fetched, verse text unchanged', async () => {
    const { page, ctx } = await newPage()
    const seen = watch(page)
    await go(page, '/surah/67')
    await page.waitForTimeout(500)
    assert(await page.locator('.tj').count() === 0, 'no .tj spans')
    assert(seen.tajweed.length === 0, 'tajweed json requested: ' + seen.tajweed)
    assert((await page.locator('#a-67-1 .ar').innerText()) === (await verses(67))[0].q, 'verse text equals stored q')
    assert((await stored(page)).tajweed !== true, 'not enabled')
    assert(await page.locator('.tj-legend').count() === 0, 'no legend while off')
    await ctx.close()
  })

  await check('tajweed: Settings "Tajwid berwarna" colours the text (no API markup in the DOM), shows the named legend, persists, switches off again', async () => {
    const { page, ctx } = await newPage()
    const seen = watch(page)
    await go(page, '/surah/67')
    await openSettings(page)
    await page.getByRole('switch', { name: /Tajwid berwarna/ }).check({ force: true })
    await page.waitForSelector('#a-67-1 .tj', { state: 'attached' })
    assert(seen.tajweed.join() === '67.json', 'only this surah\'s tajweed file: ' + seen.tajweed)
    const v = (await verses(67))[0]
    assert((await page.locator('#a-67-1 .ar').innerText()) === v.q, 'text unchanged with colours on (words + NBSP + digits)')
    const html = await page.locator('.reader-body').innerHTML()
    assert(!/<tajweed|class="?end|&lt;/.test(html), 'no API markup reached the DOM')
    const cls = await page.evaluate(() => [...new Set([...document.querySelectorAll('.reader-body .tj')].map((e) => e.className))])
    assert(cls.every((c) => /^tj tj-\d+$/.test(c)) && cls.length >= 5, 'only colour-only .tj-N classes: ' + cls.slice(0, 8))
    const pad = await page.evaluate(() => { const cs = getComputedStyle(document.querySelector('.reader-body .tj')); return [cs.paddingLeft, cs.marginLeft, cs.borderLeftWidth, cs.display].join() })
    assert(pad === '0px,0px,0px,inline', 'tajweed spans have no box: ' + pad)
    const colours = await page.evaluate(() => new Set([...document.querySelectorAll('#a-67-1 .tj')].map((e) => getComputedStyle(e).color)).size)
    assert(colours >= 3, 'several distinct colours in 67:1: ' + colours)
    // legend names every rule
    await page.getByRole('button', { name: 'Tutup', exact: true }).click().catch(() => page.keyboard.press('Escape'))
    const legend = page.locator('.reader .tj-legend')
    await legend.locator('summary').click()
    const names = await legend.locator('.tj-name b').allInnerTexts()
    for (const n of ['Hamzah wasl', 'Lam syamsiah', 'Huruf tidak dibaca', 'Mad asli', 'Qalqalah', 'Ikhfa’', 'Idgham bighunnah', 'Iqlab', 'Ghunnah']) assert(names.includes(n), 'legend names ' + n)
    assert(names.length === 17, 'all 17 rules named: ' + names.length)
    await page.waitForTimeout(200)
    assert((await stored(page)).tajweed === true, 'saved')
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('#a-67-1 .tj', { state: 'attached' })
    assert(await page.locator('.reader .tj-legend').count() === 1, 'legend after reload')
    await page.getByRole('button', { name: 'Tajwid', exact: true }).click() // the toolbar chip toggles it off again
    await page.waitForFunction(() => document.querySelectorAll('.tj').length === 0)
    assert((await page.locator('#a-67-1 .ar').innerText()) === v.q, 'back to plain text')
    await ctx.close()
    return `${cls.length} rule classes in 67:1, ${names.length} legend entries`
  })

  await check('tajweed: colours work in Amiri (text_uthmani), in mushaf view and in a Juz view that crosses surahs', async () => {
    for (const [settings, path, sel] of [
      [{ tajweed: true, arabicFont: 'amiri' }, '/surah/1', '#a-1-2 .ar'],
      [{ tajweed: true, view: 'mushaf' }, '/surah/1', '#a-1-2'],
      [{ tajweed: true }, '/juz/30', '#a-78-1 .ar'],
    ]) {
      const { page, ctx } = await newPage({ settings })
      await go(page, path)
      await page.waitForSelector(`${sel} .tj`, { state: 'attached' })
      if (settings.arabicFont === 'amiri') assert((await page.locator(sel).innerText()) === (await verses(1))[1].a + '\u00a0۝٢', 'amiri text unchanged')
      await ctx.close()
    }
  })

  await check('tajweed: tapping a coloured letter opens ONE rule popover (name + one-line hint, on screen at 375px) that Escape / outside tap / close button dismiss, and still plays the word', async () => {
    const { page, ctx } = await newPage({ width: 375, height: 740, settings: { tajweed: true } })
    const seen = watch(page)
    await go(page, '/surah/2')
    await page.waitForSelector('#a-2-5 .tj', { state: 'attached' })
    await page.locator('#a-2-5').scrollIntoViewIfNeeded()
    const pop = page.locator('.tj-pop')
    assert(await pop.count() === 0, 'closed until a tap')
    const tap = (sel) => page.locator(sel).first().click()
    await tap('#a-2-5 .w .tj')
    await pop.waitFor()
    const rule = await pop.locator('.tj-name b').innerText()
    assert(rule.length > 2 && (await pop.locator('.tj-name small').innerText()).length > 10, 'rule name + hint: ' + rule)
    assert((await pop.getAttribute('aria-label')) === rule && (await pop.getAttribute('role')) === 'dialog', 'dialog labelled with the rule')
    const box = await pop.boundingBox()
    const vp = page.viewportSize()
    assert(box.x >= 0 && box.x + box.width <= vp.width, 'inside the 375px width: ' + JSON.stringify(box))
    await poll(() => seen.wbw.length > 0, { timeout: 8000, what: 'the tap still requests the word clip' })
    await tap('#a-2-6 .tj') // another coloured span: the popover moves, never two at once
    await page.waitForTimeout(150)
    assert(await pop.count() === 1, 'one popover at a time')
    await page.keyboard.press('Escape')
    assert(await pop.count() === 0, 'Escape closes')
    await tap('#a-2-5 .w .tj'); await pop.waitFor()
    await page.mouse.click(5, 400)
    await poll(async () => (await pop.count()) === 0, { timeout: 3000, what: 'outside tap to close' })
    await tap('#a-2-5 .w .tj'); await pop.waitFor()
    await pop.getByRole('button', { name: 'Tutup' }).click()
    assert(await pop.count() === 0, 'close button closes')
    await ctx.close()
  })

  await check('tajweed: no horizontal overflow at 360 / 375px with colours on and the legend open (verse + mushaf, both fonts)', async () => {
    const bad = []
    for (const width of [360, 375]) for (const [font, view, path] of [['uthmani', 'verse', '/surah/67'], ['uthmani', 'mushaf', '/surah/2/282'], ['amiri', 'verse', '/surah/2/282']]) {
      const { page, ctx } = await newPage({ width, height: 740, settings: { tajweed: true, arabicFont: font, view, arabicSize: 60 } })
      await go(page, path)
      await page.waitForSelector('.tj', { state: 'attached' })
      await page.locator('.reader .tj-legend summary').click()
      await page.waitForTimeout(300)
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, wide: [...document.querySelectorAll('.ar, .mushaf-run, .tj-legend')].filter((e) => e.scrollWidth > e.clientWidth + 1).length }))
      if (m.sw > m.cw || m.wide) bad.push(`${width} ${font} ${view} ${path}: ${m.sw}>${m.cw}, ${m.wide} wide`)
      await ctx.close()
    }
    assert(!bad.length, bad.join('; '))
  })

  await check('tap to hear: tapping a word requests that word\'s clip (wbw/SSS_AAA_WWW.mp3) and lights the word while it sounds', async () => {
    const { page, ctx } = await newPage()
    await go(page, '/surah/1')
    const req = page.waitForRequest((r) => WBW.test(r.url()))
    await tapWord(page, '#a-1-1', 2)
    const r = await req
    assert(r.url() === 'https://audio.qurancdn.com/wbw/001_001_002.mp3', 'url ' + r.url())
    await poll(async () => (await page.locator('#a-1-1 .w.hear').count()) === 1 && (await page.locator('#a-1-1 .w[data-w="2"].hear').count()) === 1, { timeout: 8000, what: 'tapped word to light up' })
    await poll(async () => (await page.locator('.w.hear').count()) === 0, { timeout: 15000, what: 'word state to clear when the clip ends' })
    assert((await page.locator('.ayah.active').count()) === 0, 'the recitation was not started by a word tap')
    assert(await page.evaluate(() => window.__audios.filter((a) => a.src).length) >= 1, 'an <audio> played')
    await ctx.close()
  })

  await check('tap to hear: the clip number follows quran.com\'s numbering, which counts waqf signs (2:7: 7th word = 008; 2:26: first word = 002)', async () => {
    const { page, ctx } = await newPage()
    const seen = watch(page)
    await go(page, '/surah/2')
    await page.waitForSelector('#a-2-26')
    const cases = [['#a-2-7', 7, '002_007_008'], ['#a-2-7', 1, '002_007_001'], ['#a-2-26', 1, '002_026_002']]
    for (const [sel, i, want] of cases) {
      await page.locator(sel).scrollIntoViewIfNeeded()
      const before = seen.wbw.length
      await tapWord(page, sel, i)
      await poll(async () => seen.wbw.length > before, { timeout: 8000, what: 'request for ' + want })
      assert(seen.wbw[seen.wbw.length - 1] === want, `${sel} word ${i}: ${seen.wbw[seen.wbw.length - 1]} != ${want}`)
    }
    await ctx.close()
  })

  await check('tap to hear: works with tajweed colours on (tap a coloured letter) and in Amiri', async () => {
    for (const settings of [{ tajweed: true }, { arabicFont: 'amiri' }, { tajweed: true, view: 'mushaf' }]) {
      const { page, ctx } = await newPage({ settings })
      await go(page, '/surah/1')
      const sel = settings.view === 'mushaf' ? '#a-1-1' : '#a-1-1 .ar'
      if (settings.tajweed) await page.waitForSelector(`${sel} .tj`, { state: 'attached' })
      const req = page.waitForRequest((r) => WBW.test(r.url()))
      const target = settings.tajweed ? page.locator(`${sel} .w[data-w="3"] .tj`).first() : page.locator(`${sel} .w[data-w="3"]`)
      await target.click()
      assert((await req).url().endsWith('/001_001_003.mp3'), 'word 3 of 1:1')
      await ctx.close()
    }
  })

  await check('tap to hear: recitation playing -> paused for the word, resumed after it; recitation paused -> stays paused', async () => {
    const { page, ctx } = await newPage({ settings: { reciterId: AFASY } })
    await go(page, '/surah/1')
    await page.getByRole('button', { name: 'Main dari ayat 1', exact: true }).click()
    await poll(async () => { const s = await audioState(page); return s && !s.paused && s.t > 0.3 }, { what: 'recitation playing' })
    await tapWord(page, '#a-1-2', 1)
    await poll(async () => (await audioState(page)).paused, { timeout: 5000, what: 'recitation paused for the word' })
    await poll(async () => { const s = await audioState(page); return !s.paused }, { timeout: 20000, what: 'recitation resumed after the word' })
    // pause by hand, then tap a word: it must NOT resume
    await page.getByRole('button', { name: 'Jeda', exact: true }).click()
    await poll(async () => (await audioState(page)).paused, { what: 'manually paused' })
    await tapWord(page, '#a-1-2', 2)
    await page.waitForTimeout(3500)
    assert((await audioState(page)).paused, 'stayed paused')
    await ctx.close()
  })

  await check('tap to hear: setting off -> no clip request, mushaf tap plays the ayah as before; on -> mushaf tap on a word plays the word, the ۝ mark plays the ayah', async () => {
    let { page, ctx } = await newPage({ settings: { wordAudio: false, view: 'mushaf', reciterId: AFASY } })
    let seen = watch(page)
    await go(page, '/surah/1')
    assert(await page.locator('.w[data-w]').count() === 0, 'no tappable words while off')
    await page.locator('#a-1-3').click({ position: { x: 20, y: 10 } })
    await poll(async () => (await page.evaluate(() => document.querySelector('.mv.active')?.dataset.n)) === '3', { what: 'legacy tap plays ayah 3' })
    assert(seen.wbw.length === 0, 'no wbw request')
    await ctx.close()
    ;({ page, ctx } = await newPage({ settings: { view: 'mushaf', reciterId: AFASY } }))
    seen = watch(page)
    await go(page, '/surah/1')
    await tapWord(page, '#a-1-3', 1)
    await poll(async () => seen.wbw.length === 1, { what: 'word clip' })
    assert(seen.wbw[0] === '001_003_001', seen.wbw[0])
    await page.waitForTimeout(500)
    assert(await page.locator('.mv.active').count() === 0, 'a word tap does not start the recitation')
    await page.getByRole('button', { name: 'Main dari ayat 4', exact: true }).click()
    await poll(async () => (await page.evaluate(() => document.querySelector('.mv.active')?.dataset.n)) === '4', { what: 'end mark plays ayah 4' })
    await ctx.close()
  })

  await check('tap to hear: selecting text does not trigger a clip; Settings switch + toolbar chip toggle the feature and persist', async () => {
    const { page, ctx } = await newPage()
    const seen = watch(page)
    await go(page, '/surah/1')
    await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#a-1-2 .ar')); const s = getSelection(); s.removeAllRanges(); s.addRange(r) })
    await tapWord(page, '#a-1-2', 1)
    await page.waitForTimeout(600)
    assert(seen.wbw.length === 0, 'no clip while text is selected')
    await page.evaluate(() => getSelection().removeAllRanges())
    await page.getByRole('button', { name: 'Dengar kata' }).click()
    await page.waitForTimeout(200)
    assert((await stored(page)).wordAudio === false, 'chip saved the setting off')
    assert((await page.locator('#a-1-2 .w[data-w]').count()) === 0, 'off: no tappable words')
    assert(seen.wbw.length === 0, 'off: no request')
    await openSettings(page)
    const sw = page.getByRole('switch', { name: /Ketik perkataan untuk dengar/ })
    assert(!(await sw.isChecked()), 'switch shows off')
    await sw.check({ force: true })
    await page.getByRole('button', { name: 'Tutup', exact: true }).click().catch(() => page.keyboard.press('Escape'))
    await poll(async () => (await page.locator('#a-1-2 .w[data-w]').count()) === 4, { what: 'words tappable again' })
    await ctx.close()
  })

  await check('default look: with default settings (tap-to-hear on, tajweed off) the Arabic keeps whole-line heights and the same text', async () => {
    const { page, ctx } = await newPage({ width: 375, height: 800 })
    await go(page, '/surah/67')
    const q = (await verses(67))[0].q
    assert((await page.locator('#a-67-1 .ar').innerText()) === q, 'text equal')
    const info = await page.evaluate(() => [...document.querySelectorAll('.ar')].slice(0, 30).map((e) => Math.round(e.getBoundingClientRect().height)))
    // 34px font * 2.05 line height = 69.7px per line: heights are whole multiples of a line
    assert(info.every((h) => Math.abs(h / 69.7 - Math.round(h / 69.7)) < 0.05), 'heights are whole lines: ' + info.slice(0, 6))
    const body = splitQpc(q).body
    assert((await page.locator('#a-67-1 .w').allInnerTexts()).join(' ') === body, 'word spans re-join to the verse')
    await ctx.close()
  })
  // Word-by-word (karaoke) highlight of the recited word: Shuraim (10) has segments for 6235/6236 ayat. Playlist excerpt 32:5-9 starts
  // after ayah 1, so the Ta'awwudh clip plays first and the chapter-file times must still line up with the lit words.
  const PL = { v: 2, updatedAt: 1, items: [{ id: 'r32:5-9', kind: 'range', surah: 32, from: 5, to: 9 }], repeat: false, shuffle: false, starterDismissed: true }
  const lit = (page) => page.evaluate(() => {
    const els = [...document.querySelectorAll('.w.on')]
    if (els.length !== 1) return { n: els.length }
    const e = els[0]; const c = getComputedStyle(e)
    const ayah = e.closest('.mv, .ayah')
    const idx = [...ayah.querySelectorAll('.w')].indexOf(e) + 1
    return { n: 1, idx, ayah: ayah.dataset.n, bg: c.backgroundColor, ink: c.color, tjInk: e.querySelector('.tj') ? getComputedStyle(e.querySelector('.tj')).color : null, ring: c.boxShadow }
  })
  for (const [view, tajweed, scheme] of [['mushaf', true, 'dark'], ['mushaf', false, 'dark'], ['verse', true, 'dark'], ['mushaf', true, 'light']]) {
    await check(`word highlight (${view}, tajweed ${tajweed ? 'on' : 'off'}, ${scheme}): playlist excerpt 32:5-9 after the Ta'awwudh lights exactly ONE solid word that advances with the recitation, audible ink contrast`, async () => {
      const { page, ctx } = await newPage({ width: 375, height: 800, colorScheme: scheme, playlist: PL, settings: { reciterId: 10, view, tajweed, wordAudio: true, theme: scheme } })
      await go(page, '/playlist')
      await page.getByRole('button', { name: 'Main semua' }).click()
      await page.waitForTimeout(400)
      await page.evaluate(() => { history.pushState({}, '', '/surah/32'); dispatchEvent(new PopStateEvent('popstate')) }) // look at the reader, playback goes on
      const seen = []
      await poll(async () => { let l = await lit(page); if (l.n === 1 && (!seen.length || seen.at(-1).idx !== l.idx || seen.at(-1).ayah !== l.ayah)) { await page.waitForTimeout(130); const l2 = await lit(page); if (l2.n === 1 && l2.idx === l.idx && l2.ayah === l.ayah) seen.push(l2) } return seen.length >= 4 }, { timeout: 60000, every: 100, what: 'the lit word to advance 4 times' })
      assert(seen[0].ayah === '5', 'first ayah is 32:5 (excerpt start), got ' + seen[0].ayah)
      assert(seen.every((l) => l.bg !== 'rgba(0, 0, 0, 0)' && l.bg !== 'transparent'), 'lit word has a solid background: ' + JSON.stringify(seen[0]))
      assert(seen.every((l) => l.ring !== 'none'), 'lit word has a ring')
      const rgb = (c) => c.match(/\d+/g).slice(0, 3).map(Number)
      const L = (c) => { const [r, g, b] = rgb(c).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
      const cr = (a, b) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
      for (const l of seen) {
        assert(cr(l.ink, l.bg) >= 4.5, `ink ${l.ink} on ${l.bg}: ${cr(l.ink, l.bg).toFixed(2)}`)
        if (l.tjInk) assert(l.tjInk === l.ink, 'tajweed colour gives way to the highlight ink inside the lit word')
      }
      assert(new Set(seen.map((l) => l.idx)).size >= 3, 'different words were lit: ' + seen.map((l) => `${l.ayah}:${l.idx}`))
      if (scheme === 'dark' && view === 'mushaf' && tajweed) { // the screenshot for the record
        await page.screenshot({ path: join(SHOTS, 'wordhl-mushaf-tajweed-375.png') })
      }
      await ctx.close()
      return seen.map((l) => `${l.ayah}:${l.idx}`).join(' ')
    })
  }
}
