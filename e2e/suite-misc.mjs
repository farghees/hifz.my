import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { AFASY, ROOT, SHOTS, activeAyah, assert, audioState, browser, check, consoleErrors, expectUrl, go, newPage, poll } from './helpers.mjs'

export default async function run() {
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
}
