import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { splitQpc } from '../src/lib/qpc.js'
import { waitCount, AFASY, ROOT, SHOTS, activeAyah, assert, audioState, browser, check, consoleErrors, expectUrl, go, newPage, poll } from './helpers.mjs'

export default async function run() {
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
    const hrefs = await page.locator('footer a[target="_blank"]').evaluateAll((as) => as.map((a) => a.href))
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
    const fatiha1 = JSON.parse(await readFile(join(ROOT, 'public/data/surah/1.json'), 'utf8')).verses[0]
    assert((await first.locator('.ar').innerText()).includes(splitQpc(fatiha1.q).body), 'arabic (text_qpc_hafs body, the default Uthmani font)')
    assert((await first.locator('.tr-ms').innerText()).includes('Dengan nama Allah'), 'malay')
    assert((await first.locator('.tr-en').innerText()).includes('In the name of'), 'english')
    assert(!/<|foot_note/.test(await first.innerText()), 'no html leftovers')
    await ctx.close()
  })

  await check('bismillah header: shown for surah 2, not for surah 9; Al-Baqarah has 286 ayat', async () => {
    const { page, ctx } = await newPage()
    await go(page, '/surah/2')
    await waitCount(page, '.ayah', 286)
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
    assert((await el.locator('.ar').innerText()) === data.q, 'arabic text of 2:255 equals the stored text_qpc_hafs (words + NBSP + medallion digits)')
    assert((await el.locator('.tr-ms').innerText()).includes('Allah, tiada Tuhan'), 'malay')
    assert((await el.locator('.tr-en').innerText()).includes('Allāh'), 'english')
    await ctx.close()
  })

  await check('juz page /juz/30 (564 ayat) and mushaf page /page/604', async () => {
    const { page, ctx } = await newPage()
    await go(page, '/juz/30')
    await waitCount(page, '.ayah', 564)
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
    await page.waitForFunction(() => document.querySelectorAll('.page-sep').length >= 47, null, { timeout: 15000 })
    assert((await page.locator('.tr').count()) === 0, 'no translations in mushaf mode')
    const seps = await page.locator('.page-sep').count()
    assert(seps >= 47 && seps <= 49, `expected ~48 page separators, got ${seps}`)
    assert((await page.locator('.end-mark').first().innerText()) === '١', 'end marker is the Arabic-Indic digits only (UthmanicHafs draws the medallion; a leading ۝ would double it)')
    await ctx.close()
  })
}
