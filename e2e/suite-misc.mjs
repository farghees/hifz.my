import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { splitQpc } from '../src/lib/qpc.js'
import { AFASY, ROOT, SHOTS, activeAyah, assert, audioState, browser, BASE, check, consoleErrors, expectUrl, go, newPage, poll } from './helpers.mjs'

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
    assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'default is the navy/gold theme')
    await page.getByRole('group', { name: 'Tema' }).getByRole('button', { name: 'Cerah' }).click()
    assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'light variant')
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
    const v2 = JSON.parse(await readFile(join(ROOT, 'public/data/surah/1.json'), 'utf8')).verses[1]
    assert((await first.locator('.ar').innerText()).includes(splitQpc(v2.q).body), 'arabic still there')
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
    for (const [path, settings] of [['/', null], ['/surah/1', null], ['/surah/2/255', null], ['/juz/30', null], ['/page/604', null], ['/surah/36', { view: 'mushaf' }], ['/surah/1', { arabicSize: 60 }], ['/playlist', null], ['/?tab=playlist', null], ['/contributor', null]]) {
      const { page, ctx } = await newPage({ width: 360, height: 740, settings })
      await go(page, path)
      await page.waitForTimeout(400)
      const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
      if (sw > iw) bad.push(`${path} ${JSON.stringify(settings)} scrollWidth ${sw} > ${iw}`)
      await ctx.close()
    }
    assert(!bad.length, bad.join('; '))
  })

  await check('/contributor deep link (Malay): title, heading, 5 ordered names; footer link reaches it', async () => {
    const { page, ctx } = await newPage()
    await page.goto(BASE + '/contributor', { waitUntil: 'networkidle' })
    await page.waitForSelector('.contributors')
    assert((await page.locator('h1').innerText()) === 'Penyumbang', 'h1')
    assert((await page.locator('h2').innerText()) === 'Penyumbang Khas', 'h2')
    assert((await page.title()) === 'Penyumbang · Mushaf Hifz', 'document title')
    assert((await page.locator('ol.contributors li').count()) === 5, '5 names')
    assert((await page.locator('ol.contributors li').first().innerText()) === 'Hasnah binti Ibrahim', 'first name')
    await go(page, '/')
    await page.locator('footer a[href="/contributor"]').click()
    await page.waitForSelector('.contributors')
    assert(page.url().endsWith('/contributor'), 'footer link navigates')
    await ctx.close()
  })

  // =============================== screenshots ===============================
  await check('screenshots: home, playlist, surah at 375 and 1440 (navy/gold, English = the default) + light variant + Malay home/surah', async () => {
    const { readdir, unlink } = await import('node:fs/promises')
    for (const f of await readdir(SHOTS)) if (f.endsWith('.png')) await unlink(join(SHOTS, f))
    const seed = { v: 1, updatedAt: 1, items: [18, 36, 56, 67], repeat: false, shuffle: false, starterDismissed: true }
    for (const [w, h] of [[375, 812], [1440, 900]]) {
      // English (what a first-time visitor sees: nothing seeded)
      const { page, ctx } = await newPage({ width: w, height: h, playlist: seed, lang: null })
      await go(page, '/')
      await page.waitForTimeout(500)
      await page.screenshot({ path: join(SHOTS, `home-${w}.png`) })
      await go(page, '/playlist')
      await page.waitForTimeout(1200)
      await page.screenshot({ path: join(SHOTS, `playlist-${w}.png`) })
      await go(page, '/surah/1')
      await page.waitForTimeout(500)
      await page.screenshot({ path: join(SHOTS, `surah-1-${w}.png`) })
      await go(page, '/surah/2/255')
      await page.waitForTimeout(1200)
      await page.screenshot({ path: join(SHOTS, `surah-2-255-${w}.png`) })
      await ctx.close()
      // Malay (the longest-established UI language): home and a surah page
      const ms = await newPage({ width: w, height: h, playlist: seed, lang: 'ms' })
      await go(ms.page, '/')
      await ms.page.waitForTimeout(500)
      await ms.page.screenshot({ path: join(SHOTS, `home-ms-${w}.png`) })
      await go(ms.page, '/surah/1')
      await ms.page.waitForTimeout(500)
      await ms.page.screenshot({ path: join(SHOTS, `surah-1-ms-${w}.png`) })
      await ms.ctx.close()
    }
    const l = await newPage({ width: 375, height: 812, settings: { theme: 'light' }, lang: null })
    await go(l.page, '/')
    await l.page.screenshot({ path: join(SHOTS, 'home-light-375.png') })
    await go(l.page, '/surah/1')
    await l.page.waitForTimeout(400)
    await l.page.screenshot({ path: join(SHOTS, 'surah-1-light-375.png') })
    await l.ctx.close()
    const d = await newPage({ width: 1440, height: 900, settings: { view: 'mushaf' }, lang: null })
    await go(d.page, '/surah/112')
    await d.page.waitForTimeout(500)
    await d.page.screenshot({ path: join(SHOTS, 'mushaf-1440.png') })
    await d.ctx.close()
  })

  await check('no unexpected console errors / page errors during the run', async () => {
    assert(!consoleErrors.length, consoleErrors.slice(0, 3).join(' | '))
  })
}
