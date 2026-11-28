import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { AFASY, ROOT, SHOTS, activeAyah, assert, audioState, browser, check, consoleErrors, expectUrl, go, newPage, poll } from './helpers.mjs'

export default async function run() {
  // =============================== audio ===============================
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
    // smooth scrolling needs a moment: poll until the active ayah is inside the visible band
    const probe = () => page.evaluate(() => {
      const el = document.querySelector('.ayah.active'); const r = el.getBoundingClientRect()
      const ph = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--player-h')) || 0
      return { n: el.dataset.n, top: r.top, bottom: r.bottom, h: innerHeight, ph }
    })
    const vis = await poll(async () => { const v = await probe(); return v.top >= 0 && v.top < v.h - v.ph && Number(v.n) >= 14 ? v : null }, { timeout: 8000, what: 'active ayah in view: ' + JSON.stringify(await probe()) })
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
}
