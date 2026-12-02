import { assert, check, go, newPage } from './helpers.mjs'

// Multi-language UI: English is the default (also for people who already have saved settings without a language),
// Malay and Indonesian are picked in the header or the settings drawer, and the choice persists.
const text = (page) => page.evaluate(() => document.body.innerText)
const htmlLang = (page) => page.evaluate(() => document.documentElement.lang)
// a raw dictionary key ("header.settings", "tajweed.rule.x.label") must never reach the screen
const RAW_KEY = /\b(?:app|auth|ayah|common|continue|excerpt|header|home|jump|juz|mem|nf|opt|page|pager|pl|plToggle|player|reader|reciter|settings|stats|surah|sync|tab|toolbar|tajweed|title)\.[a-zA-Z]+[a-zA-Z.]*\b/

export default async function run() {
  await check('i18n: a first-time visitor gets English: html lang, title, hero, surah meaning in English, aria-labels', async () => {
    const { page, ctx } = await newPage({ lang: null })
    await go(page, '/')
    assert((await htmlLang(page)) === 'en', 'html lang=en, got ' + await htmlLang(page))
    assert((await page.title()) === 'Read, listen & memorise · Mushaf Hifz', 'title: ' + await page.title())
    assert(/Read, listen & memorise/.test(await page.locator('h1').innerText()), 'hero in English')
    const card = page.locator('.surah-card').nth(1)
    assert(/The Cow/.test(await card.innerText()) && !/Lembu/.test(await card.innerText()), 'Al-Baqarah meaning in English: ' + await card.innerText())
    assert(/286 verses/.test(await card.getAttribute('aria-label')), 'card aria: ' + await card.getAttribute('aria-label'))
    assert(await page.getByRole('button', { name: 'Open settings' }).isVisible(), 'English aria-label on the settings button')
    assert(await page.getByRole('tab', { name: 'Bookmarks' }).isVisible(), 'English tab')
    assert(await page.locator('.lang-select').inputValue() === 'en', 'header picker shows EN')
    assert(!RAW_KEY.test(await text(page)), 'no raw key on the home page')
    await ctx.close()
  })

  await check('i18n: existing users with saved settings but no language also get English (the default changed on purpose)', async () => {
    const { page, ctx } = await newPage({ lang: null, settings: { theme: 'light', showEn: false } })
    await go(page, '/')
    assert((await htmlLang(page)) === 'en', 'html lang=en')
    assert(await page.getByRole('button', { name: 'Open settings' }).isVisible(), 'English UI')
    assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'their other settings are kept')
    await ctx.close()
  })

  await check('i18n: header picker switches to Malay and Indonesian live, sets <html lang>, flips surah meanings, persists across reload', async () => {
    const { page, ctx } = await newPage({ lang: null })
    await go(page, '/')
    await page.locator('.lang-select').selectOption('ms')
    assert((await htmlLang(page)) === 'ms', 'html lang=ms')
    assert(/Baca, dengar & hafal/.test(await page.locator('h1').innerText()), 'hero in Malay')
    assert(/Lembu Betina/.test(await page.locator('.surah-card').nth(1).innerText()), 'Malay meaning')
    assert(await page.getByRole('button', { name: 'Buka tetapan' }).isVisible(), 'Malay aria-label')
    assert((await page.title()) === 'Baca, dengar & hafal · Mushaf Hifz', 'title in Malay: ' + await page.title())
    await page.locator('.lang-select').selectOption('id')
    assert((await htmlLang(page)) === 'id', 'html lang=id')
    assert(/Baca, dengar & hafalkan/.test(await page.locator('h1').innerText()), 'hero in Indonesian')
    assert(await page.getByRole('button', { name: 'Buka pengaturan' }).isVisible(), 'Indonesian aria-label')
    assert(/Lembu Betina/.test(await page.locator('.surah-card').nth(1).innerText()), 'Indonesian reuses the Malay meaning')
    assert(/286 ayat/.test(await page.locator('.surah-card').nth(1).getAttribute('aria-label')), 'Indonesian card aria')
    assert((await page.evaluate(() => JSON.parse(localStorage.getItem('hifz.full.settings.v1')).lang)) === 'id', 'saved in settings')
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('.surah-card')
    assert((await htmlLang(page)) === 'id' && (await page.locator('.lang-select').inputValue()) === 'id', 'still Indonesian after reload')
    assert(!RAW_KEY.test(await text(page)), 'no raw key')
    await ctx.close()
  })

  await check('i18n: settings drawer has the language picker (English / Bahasa Melayu / Bahasa Indonesia) and the whole drawer follows it', async () => {
    const { page, ctx } = await newPage({ lang: null })
    await go(page, '/')
    await page.getByRole('button', { name: 'Open settings' }).click()
    const dlg = page.getByRole('dialog', { name: 'Settings' })
    assert(await dlg.isVisible(), 'English drawer title')
    const group = dlg.getByRole('group', { name: 'Interface language' })
    assert((await group.getByRole('button', { name: 'English' }).getAttribute('aria-pressed')) === 'true', 'English selected')
    assert(await dlg.getByRole('switch', { name: /Colour-coded tajweed/ }).count() === 1, 'English switch label')
    await group.getByRole('button', { name: 'Bahasa Indonesia' }).click()
    const dlgId = page.getByRole('dialog', { name: 'Pengaturan' })
    assert(await dlgId.isVisible(), 'drawer re-labelled in Indonesian without closing')
    assert(await dlgId.getByRole('switch', { name: /Tajwid berwarna/ }).count() === 1, 'Indonesian switch label')
    await dlgId.getByRole('group', { name: 'Bahasa antarmuka' }).getByRole('button', { name: 'Bahasa Melayu' }).click()
    assert(await page.getByRole('dialog', { name: 'Tetapan' }).isVisible(), 'Malay drawer')
    assert(!RAW_KEY.test(await text(page)), 'no raw key in the drawer')
    await ctx.close()
  })

  await check('i18n: reader, playlist empty state, toasts and dialogs in English', async () => {
    const { page, ctx } = await newPage({ lang: null })
    await go(page, '/surah/112')
    assert(await page.getByRole('button', { name: 'Play from verse 1', exact: true }).isVisible(), 'play button aria')
    assert(/4 verses/.test(await page.locator('.sh-meta').innerText()) && /Meccan/.test(await page.locator('.sh-meta').innerText()), 'surah heading meta: ' + await page.locator('.sh-meta').innerText())
    assert(/The Sincerity/.test(await page.locator('.sh-meaning').innerText()), 'surah meaning in English')
    await page.getByRole('button', { name: 'Save an excerpt from verse 2', exact: true }).click()
    const d = page.getByRole('dialog', { name: 'Save excerpt' })
    await d.getByLabel('To verse').fill('9')
    assert(/between 1 and 4/.test(await d.getByRole('alert').innerText()), 'validation message in English: ' + await d.getByRole('alert').innerText())
    await d.getByLabel('To verse').fill('3')
    await d.getByRole('button', { name: 'Add to Playlist' }).click()
    assert(/Al-Ikhlas 2–3 added to Playlist/.test(await page.locator('.toast').innerText()), 'toast: ' + await page.locator('.toast').innerText())
    await go(page, '/playlist')
    assert(/1 surah|0 surahs/.test(await page.locator('.pl-summary').innerText()) && /1 excerpt/.test(await page.locator('.pl-summary').innerText()), 'summary: ' + await page.locator('.pl-summary').innerText())
    assert(/verses 2–3/.test(await page.locator('.pl-row').first().innerText()), 'row: ' + await page.locator('.pl-row').first().innerText())
    await page.getByRole('button', { name: 'Clear', exact: true }).click()
    await page.getByRole('button', { name: /Sure\?/ }).click()
    assert(await page.getByRole('heading', { name: 'Your playlist is empty' }).isVisible(), 'empty state in English')
    assert(!RAW_KEY.test(await text(page)), 'no raw key')
    await ctx.close()
  })

  await check('i18n: 404 and juz page in each language', async () => {
    for (const [lang, h1, eyebrow] of [['en', /Juz not found/, /juz/i], ['ms', /Juz tidak ditemui/, /juz/i], ['id', /Juz tidak ditemukan/, /juz/i]]) {
      const { page, ctx } = await newPage({ lang })
      await go(page, '/juz/31')
      assert(h1.test(await page.locator('h1').innerText()), `${lang} 404: ` + await page.locator('h1').innerText())
      await go(page, '/juz/1')
      assert(eyebrow.test(await page.locator('.view-head .eyebrow').innerText()), `${lang} juz eyebrow`)
      assert(!RAW_KEY.test(await text(page)), `${lang}: no raw key`)
      await ctx.close()
    }
  })

  await check('i18n: longer English strings do not clip: playlist rows keep their duration at 375px, "N verses" stays on one line on the surah cards', async () => {
    const seed = { v: 2, updatedAt: 1, items: [18, 56, 2].map((n) => ({ id: 's' + n, kind: 'surah', surah: n })), repeat: false, shuffle: false, starterDismissed: true }
    for (const lang of ['en', 'ms']) {
      const { page, ctx } = await newPage({ lang, width: 375, height: 800, playlist: seed })
      await go(page, '/playlist')
      await page.waitForFunction(() => [...document.querySelectorAll('.pl-name .small')].every((e) => /\d+\s?(m|j|h)/.test(e.textContent)), null, { timeout: 15000 })
      const clipped = await page.evaluate(() => [...document.querySelectorAll('.pl-name .small')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))
      assert(!clipped.length, `${lang}: playlist meta clipped: ${clipped.join(' | ')}`)
      await go(page, '/')
      const split = await page.evaluate(() => [...document.querySelectorAll('.sc-meta > span:last-child')].filter((e) => e.getBoundingClientRect().height > 20).map((e) => e.textContent))
      assert(!split.length, `${lang}: "N verses" wrapped: ${split.slice(0, 3).join(' | ')}`)
      await ctx.close()
    }
  })

  await check('i18n: header picker: shown from 380px up without crowding the brand (chevron clear of the letters); signed in on a phone it gives way to the avatar', async () => {
    const geom = (page) => page.evaluate(() => {
      const r = (s) => document.querySelector(s)?.getBoundingClientRect()
      const brand = r('.brand-text strong'); const acts = r('.header-actions'); const sel = document.querySelector('.lang-select')
      return { brandRight: brand.right, actsLeft: acts.left, shown: !!sel && getComputedStyle(sel).display !== 'none', padRight: sel ? parseFloat(getComputedStyle(sel).paddingRight) : 0, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }
    })
    for (const lang of ['en', 'id']) for (const w of [380, 390, 1440]) {
      const { page, ctx } = await newPage({ lang, width: w, height: 700 })
      await go(page, '/')
      const g = await geom(page)
      assert(g.shown && g.padRight >= 20, `${lang}@${w}: picker shown (${g.shown}) with room for the chevron (padding-right ${g.padRight})`)
      assert(g.brandRight <= g.actsLeft && g.sw <= g.cw, `${lang}@${w}: brand ends ${g.brandRight} before the actions start ${g.actsLeft}, no overflow`)
      await ctx.close()
    }
    const narrow = await newPage({ lang: 'en', width: 375, height: 700 })
    await go(narrow.page, '/')
    assert(!(await geom(narrow.page)).shown, '375px: picker hidden (the settings drawer has it)')
    await narrow.ctx.close()
    const me = [['**/api/config', (r) => r.fulfill({ json: { googleClientId: 'x.apps.googleusercontent.com' } })], ['**/api/me', (r) => r.fulfill({ json: { user: { name: 'Muhammad Abdul Rahman', email: 'a@b.c', picture: '' } } })], ['https://accounts.google.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: '' })],
      ['**/api/progress', (r) => r.abort()], ['**/api/playlist', (r) => r.abort()]] // (a real server would 401 the sync calls of this fake session)
    const out = await newPage({ lang: 'en', width: 390, height: 700, routes: me })
    await go(out.page, '/')
    await out.page.waitForSelector('.user-chip')
    const g = await geom(out.page)
    assert(!g.shown && g.brandRight <= g.actsLeft, `signed in @390: picker hidden (${g.shown}), brand ends ${g.brandRight} before the actions start ${g.actsLeft}`)
    await out.ctx.close()
  })

  await check('i18n: header stays on one row at 320px with the language picker (no horizontal overflow)', async () => {
    const { page, ctx } = await newPage({ lang: 'id', width: 320, height: 700 })
    await go(page, '/')
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, h: document.querySelector('.site-header').offsetHeight }))
    assert(o.sw <= o.cw, `horizontal overflow ${o.sw} > ${o.cw}`)
    await ctx.close()
  })
}
