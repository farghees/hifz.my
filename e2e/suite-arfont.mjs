// Arabic font: KFGQPC UthmanicHafs (quran.com's "Uthmani QPC Hafs" style) by default, Amiri Quran as an option.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { splitQpc } from '../src/lib/qpc.js'
import { AFASY, ROOT, assert, check, go, newPage, poll } from './helpers.mjs'

const SETTINGS_KEY = 'hifz.full.settings.v1'
const verses = async (s) => JSON.parse(await readFile(join(ROOT, `public/data/surah/${s}.json`), 'utf8')).verses
const arFamily = (page, sel = '.ar') => page.evaluate((q) => getComputedStyle(document.querySelector(q)).fontFamily, sel)
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), SETTINGS_KEY)

export default async function run() {
  await check('arabic font: Uthmani (UthmanicHafs) is the default; its woff2 is preloaded and fetched exactly once', async () => {
    const { page, ctx } = await newPage()
    const hits = []
    page.on('request', (r) => { if (/UthmanicHafs.*\.woff2/.test(r.url())) hits.push(r.resourceType()) })
    await go(page, '/surah/67')
    await page.waitForTimeout(600)
    assert(hits.length === 1, `UthmanicHafs woff2 requested ${hits.length}x: ${hits}`)
    assert(await page.locator('link[rel=preload][as=font][type="font/woff2"][crossorigin][href$="UthmanicHafs1Ver18.woff2"]').count() === 1, 'one font preload in <head>')
    assert((await page.locator('link[rel=preload]').count()) === 1, 'only that one woff2 is preloaded')
    const st = await page.evaluate(() => ({ af: document.documentElement.dataset.arfont, ok: document.fonts.check('34px UthmanicHafs', 'ب'), loaded: [...document.fonts].filter((f) => f.family.includes('UthmanicHafs') && f.status === 'loaded').length }))
    assert(st.af === 'uthmani' && st.ok && st.loaded === 1, JSON.stringify(st))
    assert(/^UthmanicHafs,/.test(await arFamily(page)), 'verse font-family: ' + await arFamily(page))
    assert(/^UthmanicHafs,/.test(await arFamily(page, '.bismillah')), 'bismillah header font-family')
    assert(/^"?Amiri Quran/.test(await arFamily(page, '.sh-ar')), 'surah title keeps Amiri Quran: ' + await arFamily(page, '.sh-ar'))
    await ctx.close()
    return 'fetched once'
  })

  await check('arabic font: verse view shows text_qpc_hafs + an ayah-end medallion (digits only); bismillah from the data', async () => {
    const { page, ctx } = await newPage()
    await go(page, '/surah/67')
    const v = (await verses(67))[0]
    const el = page.locator('#a-67-1 .ar')
    assert((await el.innerText()) === v.q, 'verse text equals stored q (words + NBSP + ٠-٩ digits)')
    assert((await page.locator('#a-67-1 .ayah-end').innerText()) === '١', 'medallion digits')
    const fatiha = await verses(1)
    assert((await page.locator('.bismillah').innerText()) === splitQpc(fatiha[0].q).body, 'bismillah equals 1:1 q body')
    await ctx.close()
  })

  await check('arabic font: Settings drawer "Fon Arab" switches to Amiri live, persists, survives reload, and switches back', async () => {
    const { page, ctx } = await newPage()
    await go(page, '/surah/67')
    await page.getByRole('button', { name: 'Buka tetapan' }).click()
    const group = page.getByRole('group', { name: 'Fon Arab' })
    assert(await group.getByRole('button', { name: 'Uthmani (quran.com)' }).getAttribute('aria-pressed') === 'true', 'Uthmani is selected by default')
    const sample = await page.locator('.ar-sample').innerText()
    const fatiha = await verses(1)
    assert(sample === splitQpc(fatiha[1].q).body, 'sample is 1:2 q body')
    await group.getByRole('button', { name: 'Amiri' }).click()
    const v = (await verses(67))[0]
    assert((await page.locator('#a-67-1 .ar').innerText()) === v.a + ' ۝١', 'amiri: text_uthmani + ۝ + digits')
    assert((await page.locator('.ar-sample').innerText()) === fatiha[1].a, 'sample switches')
    assert((await page.locator('.bismillah').innerText()) === fatiha[0].a, 'bismillah switches')
    assert(/^"?Amiri Quran/.test(await arFamily(page)), 'amiri font-family: ' + await arFamily(page))
    await page.waitForTimeout(200)
    assert((await stored(page)).arabicFont === 'amiri', 'saved in the settings store: ' + JSON.stringify(await stored(page)))
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('.ayah')
    assert(await page.evaluate(() => document.documentElement.dataset.arfont) === 'amiri', 'still amiri after reload')
    assert(/^"?Amiri Quran/.test(await arFamily(page)), 'amiri font-family after reload')
    await page.getByRole('button', { name: 'Buka tetapan' }).click()
    await page.getByRole('group', { name: 'Fon Arab' }).getByRole('button', { name: 'Uthmani (quran.com)' }).click()
    assert((await page.locator('#a-67-1 .ar').innerText()) === v.q, 'back to Uthmani')
    assert(/^UthmanicHafs,/.test(await arFamily(page)), 'font-family back')
    await ctx.close()
  })

  await check('arabic font: mushaf view end marks are digits only in Uthmani, ۝ + digits in Amiri', async () => {
    for (const [font, want] of [['uthmani', '٢'], ['amiri', '۝٢']]) {
      const { page, ctx } = await newPage({ settings: { view: 'mushaf', arabicFont: font } })
      await go(page, '/surah/1')
      assert(new RegExp(font === 'uthmani' ? '^UthmanicHafs,' : '^"?Amiri Quran').test(await arFamily(page, '#a-1-2 .end-mark')), `${font}: end-mark font-family ${await arFamily(page, '#a-1-2 .end-mark')}`)
      assert((await page.locator('#a-1-2 .end-mark').innerText()) === want, `${font}: end-mark ${await page.locator('#a-1-2 .end-mark').innerText()}`)
      const text = await page.locator('#a-1-2').innerText()
      assert(text.startsWith((await verses(1))[1][font === 'uthmani' ? 'q' : 'a'].split(' ')[0].slice(0, 6)), `${font}: verse text used`)
      await ctx.close()
    }
  })

  for (const font of ['uthmani', 'amiri']) {
    await check(`arabic font (${font}): word highlight follows the recitation in verse view`, async () => {
      const { page, ctx } = await newPage({ settings: { reciterId: AFASY, arabicFont: font } })
      await go(page, '/surah/1')
      await page.getByRole('button', { name: 'Main dari ayat 1', exact: true }).click()
      const seen = new Set()
      await poll(async () => {
        const w = await page.evaluate(() => { const on = document.querySelector('#a-1-1 .w.on'); return on ? [...document.querySelectorAll('#a-1-1 .w')].indexOf(on) + 1 : 0 })
        if (w) seen.add(w)
        return seen.size >= 2
      }, { timeout: 30000, what: `word highlight to advance (${font})` })
      const v = (await verses(1))[0]
      const field = font === 'uthmani' ? 'q' : 'a'
      const body = field === 'q' ? splitQpc(v.q).body : v.a
      const words = await page.locator('#a-1-1 .w').allInnerTexts()
      assert(words.join(' ') === body, `word spans re-join to the displayed text: ${words.join(' ')} vs ${body}`)
      assert(words.length === 4, 'Bismillah has 4 words')
      await ctx.close()
      return `words seen ${[...seen].join(',')}`
    })
  }

  await check('arabic font: no horizontal overflow at 360px at the largest sizes (60 slider max, 64 stored max), verse + mushaf, both fonts, surah 2 / 67', async () => {
    const bad = []
    for (const font of ['uthmani', 'amiri']) for (const size of [60, 64]) for (const [path, view] of [['/surah/67', 'verse'], ['/surah/2/282', 'verse'], ['/surah/67', 'mushaf'], ['/surah/2', 'mushaf'], ['/surah/2/282', 'mushaf']]) {
      const { page, ctx } = await newPage({ width: 360, height: 740, settings: { arabicFont: font, arabicSize: size, view } })
      await go(page, path)
      await page.waitForTimeout(500)
      const m = await page.evaluate(() => {
        const r = document.documentElement
        const wide = [...document.querySelectorAll('.ar, .mushaf-run, .bismillah, .sh-ar')].filter((e) => e.scrollWidth > e.clientWidth + 1).length
        return { sw: r.scrollWidth, cw: r.clientWidth, wide }
      })
      if (m.sw > m.cw || m.wide) bad.push(`${font} ${size}px ${view} ${path}: scrollWidth ${m.sw} > ${m.cw}, ${m.wide} arabic blocks overflow`)
      await ctx.close()
    }
    assert(!bad.length, bad.join('; '))
  })
}
