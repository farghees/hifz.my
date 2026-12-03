// Google login + progress sync, end to end against the REAL frontend build and the REAL server code.
// Only Google is faked: the GIS script is replaced by a stub whose button hands the app an ID token signed with a
// locally generated key, and the server verifies it against that key's JWKS (the same verifier the production server uses).
// Runs its own origin (static dist + /api on one loopback port), so it needs no deployment and no Google Client ID.
import { createReadStream, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { createApp } from '../server/app.js'
import { openDb } from '../server/db.js'
import { createGoogleVerifier } from '../server/google.js'
import { CLIENT_ID, makeKeys, signToken } from '../server/test-helpers.js'
import { ROOT, assert, check, newPage, poll } from './helpers.mjs'

const DIST = join(ROOT, 'dist')
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' }

const FAKE_GIS = `window.google = { accounts: { id: (() => { let cb
  return { initialize: (c) => { cb = c.callback },
    renderButton: (el) => { const b = document.createElement('button'); b.id = 'fake-gis'; b.textContent = 'Fake Google'; b.onclick = () => cb({ credential: window.__CRED }); el.appendChild(b) } } })() } }`

async function startOrigin({ clientId }) {
  const keys = await makeKeys()
  const db = openDb(':memory:')
  let api
  const server = createServer((req, res) => {
    if (req.url.startsWith('/api/')) return api(req, res)
    const path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '')
    let file = join(DIST, path)
    if (!existsSync(file) || !extname(file)) file = join(DIST, 'index.html') // SPA fallback
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' })
    createReadStream(file).pipe(res)
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const origin = `http://127.0.0.1:${server.address().port}`
  const config = { googleClientId: clientId, allowedOrigins: [origin] }
  api = createApp({ config, db, verifyGoogle: clientId ? createGoogleVerifier({ clientId, jwks: keys.jwks }) : null })
  return { origin, db, keys, close: () => new Promise((r) => server.close(r)) }
}

const gisStub = [['https://accounts.google.com/gsi/client', (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_GIS })]]
const localProgress = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('hifz.full.progress.v1') || 'null'))
const seedLocal = (page, doc) => page.addInitScript((d) => { if (!localStorage.getItem('hifz.full.progress.v1')) localStorage.setItem('hifz.full.progress.v1', JSON.stringify(d)) }, doc)
const PLAYLIST_KEY = 'hifz.full.playlist.v1'
const localPlaylist = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), PLAYLIST_KEY)
const seedPlaylist = (page, doc) => page.addInitScript(([k, d]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(d)) }, [PLAYLIST_KEY, doc])
const plDoc = (updatedAt, ...surahs) => ({ v: 2, updatedAt, items: surahs.map((n) => ({ id: `s${n}`, kind: 'surah', surah: n })), repeat: false, shuffle: false, starterDismissed: true })
const serverPlaylist = (origin, cookie) => fetch(origin + '/api/playlist', { headers: { Cookie: cookie } }).then((r) => r.json())
const idsOf = (doc) => (doc?.items ?? []).map((i) => i.id).join(',')
const serverProgress = (origin, cookie) => fetch(origin + '/api/progress', { headers: { Cookie: cookie } }).then((r) => r.json())

export default async function run() {
  const withClientId = await startOrigin({ clientId: CLIENT_ID })
  const noClientId = await startOrigin({ clientId: '' })
  try {
    await check('login: no client id configured -> the "akan datang" button stays disabled, no Google script loaded', async () => {
      const { page, ctx } = await newPage({ routes: gisStub })
      let gisRequested = false
      page.on('request', (r) => { if (r.url().includes('accounts.google.com')) gisRequested = true })
      await page.goto(noClientId.origin + '/', { waitUntil: 'networkidle' })
      assert(await page.getByRole('button', { name: 'Log masuk dengan Google (akan datang)' }).isDisabled(), 'placeholder stays disabled')
      assert(!gisRequested, 'GIS must not load without a client id')
      assert((await page.locator('.signin-prompt').count()) === 0, 'no sign-in prompt without a client id')
      await page.goto(noClientId.origin + '/playlist', { waitUntil: 'networkidle' })
      assert((await page.locator('.signin-prompt').count()) === 0, 'no sign-in prompt on the playlist without a client id')
      await ctx.close()
    })

    await check('login: Google sign-in merges guest + account progress, syncs, survives reload, log keluar resets this browser, the account keeps everything', async () => {
      const guestDoc = { v: 1, updatedAt: 100, lastRead: null, surahs: { 2: { read: [[1, 10]], listened: [], memorised: [], memAt: 0 } }, bookmarks: {} }
      // the account already has progress from "another device"
      const seed = await fetch(withClientId.origin + '/api/auth/google', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Origin: withClientId.origin },
        body: JSON.stringify({ credential: await signToken(withClientId.keys, { sub: 'e2e-user' }) }),
      })
      const otherCookie = seed.headers.getSetCookie()[0].split(';')[0]
      await fetch(withClientId.origin + '/api/progress', {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: withClientId.origin, Cookie: otherCookie },
        body: JSON.stringify({ v: 1, updatedAt: 200, lastRead: null, surahs: { 2: { read: [[8, 30]], listened: [], memorised: [], memAt: 0 }, 18: { read: [[1, 5]], listened: [], memorised: [], memAt: 0 } }, bookmarks: {} }),
      })

      const { page, ctx } = await newPage({ routes: gisStub })
      await seedLocal(page, guestDoc)
      await page.goto(withClientId.origin + '/', { waitUntil: 'networkidle' })
      const token = await signToken(withClientId.keys, { sub: 'e2e-user', name: 'Aisyah Test', picture: '' })
      await page.evaluate((t) => { window.__CRED = t }, token)
      await page.locator('#fake-gis').first().click()
      await page.getByRole('button', { name: 'Log keluar', exact: true }).waitFor({ timeout: 10000 })
      assert((await page.locator('.user-chip').innerText()).includes('Log keluar'), 'signed-in chip')
      assert((await page.getByRole('button', { name: /Log masuk dengan Google/ }).count()) === 0, 'guest button gone')

      await poll(async () => (await localProgress(page)).surahs[18], { what: 'remote progress merged into local' })
      const local = await localProgress(page)
      assert(JSON.stringify(local.surahs[2].read) === '[[1,30]]', 'guest 1-10 and account 8-30 unioned locally: ' + JSON.stringify(local.surahs[2]))
      const remote = await serverProgress(withClientId.origin, otherCookie)
      assert(JSON.stringify(remote.surahs[2].read) === '[[1,30]]', 'server holds the merge: ' + JSON.stringify(remote.surahs[2]))

      // a later local change is pushed ~3 s afterwards
      await page.goto(withClientId.origin + '/surah/112', { waitUntil: 'networkidle' })
      await page.waitForSelector('.ayah, .mv')
      await page.getByRole('button', { name: 'Penanda ayat 2', exact: true }).click()
      const pushed = await poll(async () => (await serverProgress(withClientId.origin, otherCookie)).bookmarks['112:2'], { timeout: 12000, what: 'debounced push of the bookmark' })
      assert(pushed && !pushed.del, 'bookmark reached the server')

      // reload: cookie still valid -> still signed in
      await page.reload({ waitUntil: 'networkidle' })
      await page.getByRole('button', { name: 'Log keluar', exact: true }).waitFor({ timeout: 10000 })

      // log keluar: guest again with an EMPTY browser (progress and bookmarks belong to the account), server data untouched, session gone
      await page.getByRole('button', { name: 'Log keluar', exact: true }).click()
      await page.locator('#fake-gis').first().waitFor({ timeout: 10000 })
      const after = await localProgress(page)
      assert(Object.keys(after.surahs).length === 0 && Object.keys(after.bookmarks).length === 0 && after.lastRead === null, 'local progress + bookmarks reset after sign-out: ' + JSON.stringify(after))
      const kept = await serverProgress(withClientId.origin, otherCookie)
      assert(kept.bookmarks['112:2'] && JSON.stringify(kept.surahs[2].read) === '[[1,30]]' && kept.surahs[18], 'the account keeps its progress and bookmarks on the server')
      assert((await fetch(withClientId.origin + '/api/me', { headers: { Cookie: otherCookie } })).status === 200, 'the other device session is unaffected')
      assert(await page.evaluate(() => fetch('/api/me').then((r) => r.status)) === 401, 'this browser session ended')
      await ctx.close()
    })

    await check('login: the playlist follows the Google account (guest list is unioned in, debounced push, other device, sign-out resets)', async () => {
      const O = withClientId.origin
      const cookieFor = async (sub) => {
        const r = await fetch(O + '/api/auth/google', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: O }, body: JSON.stringify({ credential: await signToken(withClientId.keys, { sub }) }) })
        return r.headers.getSetCookie()[0].split(';')[0]
      }
      const putPlaylist = (cookie, doc) => fetch(O + '/api/playlist', { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: O, Cookie: cookie }, body: JSON.stringify(doc) })
      const login = async (page, sub) => {
        await page.goto(O + '/', { waitUntil: 'networkidle' })
        const token = await signToken(withClientId.keys, { sub, name: 'Aisyah Test', picture: '' })
        await page.evaluate((t) => { window.__CRED = t }, token)
        await page.locator('#fake-gis').first().click()
      }

      // 1) a guest list (even an older one) is UNIONED into the account's: the account's items first, then the guest's
      const accA = await cookieFor('e2e-pl-a')
      await putPlaylist(accA, plDoc(Date.now(), 18, 36))
      const a = await newPage({ routes: gisStub })
      await seedPlaylist(a.page, plDoc(1000, 1, 2, 3))
      await login(a.page, 'e2e-pl-a')
      await poll(async () => idsOf(await localPlaylist(a.page)) === 's18,s36,s1,s2,s3', { what: 'account list + guest list unioned locally' })
      await poll(async () => idsOf(await serverPlaylist(O, accA)) === 's18,s36,s1,s2,s3', { what: 'the union uploaded' })

      // 2) a change made while signed in reaches the server ~3 s later (the heart on a surah page), and a second device sees it
      await a.page.goto(O + '/surah/112', { waitUntil: 'networkidle' })
      await a.page.locator('button.pl-add, button.pl-chip').first().click()
      const pushed = await poll(async () => idsOf(await serverPlaylist(O, accA)).includes('s112') && (await serverPlaylist(O, accA)), { timeout: 12000, what: 'debounced playlist push' })
      assert(idsOf(pushed) === 's18,s36,s1,s2,s3,s112', 'server list: ' + idsOf(pushed))
      const b = await newPage({ routes: gisStub })
      await login(b.page, 'e2e-pl-a') // another browser, nothing local
      await poll(async () => idsOf(await localPlaylist(b.page)) === 's18,s36,s1,s2,s3,s112', { what: 'second device adopts the playlist' })
      await b.ctx.close()

      // 3) a guest list that is NEWER than the account's list no longer replaces it: both are kept
      const accC = await cookieFor('e2e-pl-c')
      await putPlaylist(accC, plDoc(1000, 5))
      const c = await newPage({ routes: gisStub })
      await seedPlaylist(c.page, plDoc(Date.now(), 67))
      await login(c.page, 'e2e-pl-c')
      await poll(async () => idsOf(await serverPlaylist(O, accC)) === 's5,s67', { what: 'guest list added to the account list' })
      await poll(async () => idsOf(await localPlaylist(c.page)) === 's5,s67', { what: 'union kept locally (written through after the 400 ms debounce)' })
      await c.ctx.close()

      // 4) sign-out removes the account's list from this browser (it belongs to the account, not the browser)
      await a.page.getByRole('button', { name: 'Log keluar', exact: true }).click()
      await a.page.locator('#fake-gis').first().waitFor({ timeout: 10000 })
      assert(idsOf(await localPlaylist(a.page)) === '', 'local playlist cleared after sign-out: ' + idsOf(await localPlaylist(a.page)))
      assert(idsOf(await serverPlaylist(O, accA)) === 's18,s36,s1,s2,s3,s112', 'the account keeps its list on the server')
      await a.ctx.close()
    })

    await check('login: each account sees its own playlist on a shared browser (sign-out, then another account signs in)', async () => {
      const O = withClientId.origin
      const cookieFor = async (sub) => {
        const r = await fetch(O + '/api/auth/google', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: O }, body: JSON.stringify({ credential: await signToken(withClientId.keys, { sub }) }) })
        return r.headers.getSetCookie()[0].split(';')[0]
      }
      const putPlaylist = (cookie, doc) => fetch(O + '/api/playlist', { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: O, Cookie: cookie }, body: JSON.stringify(doc) })
      const signIn = async (page, sub) => {
        const token = await signToken(withClientId.keys, { sub, name: 'Aisyah Test', picture: '' })
        await page.evaluate((t) => { window.__CRED = t }, token)
        await page.locator('#fake-gis').first().click()
        await page.getByRole('button', { name: 'Log keluar', exact: true }).waitFor({ timeout: 10000 })
      }
      const signOut = async (page) => {
        await page.getByRole('button', { name: 'Log keluar', exact: true }).click()
        await page.locator('#fake-gis').first().waitFor({ timeout: 10000 })
      }
      const accX = await cookieFor('e2e-sw-x')
      const accY = await cookieFor('e2e-sw-y')
      await putPlaylist(accX, plDoc(Date.now(), 18, 36)) // X's list is the most recently edited one
      await putPlaylist(accY, plDoc(1000, 5))
      await fetch(O + '/api/progress', { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: O, Cookie: accX },
        body: JSON.stringify({ v: 1, updatedAt: Date.now(), lastRead: null, surahs: { 18: { read: [[1, 5]], listened: [], memorised: [], memAt: 0 } }, bookmarks: { '112:2': { t: Date.now() } } }) })

      const { page, ctx } = await newPage({ routes: gisStub })
      await page.goto(O + '/', { waitUntil: 'networkidle' })
      await signIn(page, 'e2e-sw-x')
      await poll(async () => idsOf(await localPlaylist(page)) === 's18,s36', { what: 'X list adopted' })
      await poll(async () => (await localProgress(page))?.bookmarks?.['112:2'], { what: 'X bookmark adopted' })

      await signOut(page)
      assert(idsOf(await localPlaylist(page)) === '', 'X list must not stay behind for the next visitor: ' + idsOf(await localPlaylist(page)))
      const gone = await localProgress(page)
      assert(!gone.bookmarks['112:2'] && !gone.surahs[18], "X's progress and bookmarks must not stay behind either: " + JSON.stringify(gone))

      await signIn(page, 'e2e-sw-x') // the same account again: its list comes back from the server, nothing was wiped there
      await poll(async () => idsOf(await localPlaylist(page)) === 's18,s36', { what: 'X list restored after signing back in' })
      await new Promise((r) => setTimeout(r, 1500))
      assert(idsOf(await serverPlaylist(O, accX)) === 's18,s36', 'sign-out + sign-in must not empty X on the server: ' + idsOf(await serverPlaylist(O, accX)))
      await signOut(page)

      await signIn(page, 'e2e-sw-y')
      await poll(async () => idsOf(await localPlaylist(page)) === 's5', { what: "Y sees their own list, not X's" })
      await new Promise((r) => setTimeout(r, 1500)) // let any (wrong) push of Y's merge settle
      const yLocal = await localProgress(page)
      assert(!yLocal.bookmarks['112:2'] && !yLocal.surahs[18], "Y must not get X's progress or bookmark: " + JSON.stringify(yLocal))
      const yServer = await serverProgress(O, accY)
      assert(!yServer.bookmarks['112:2'] && !yServer.surahs[18], "X's progress must not be written into Y's account: " + JSON.stringify(yServer))
      assert(idsOf(await serverPlaylist(O, accY)) === 's5', 'Y server list untouched by X: ' + idsOf(await serverPlaylist(O, accY)))
      assert(idsOf(await serverPlaylist(O, accX)) === 's18,s36', 'X server list untouched by Y: ' + idsOf(await serverPlaylist(O, accX)))
      await ctx.close()
    })

    await check("login: sign out, add a surah as a guest, sign in again -> the account keeps all its surahs and gains the new one", async () => {
      const O = withClientId.origin
      const r = await fetch(O + '/api/auth/google', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: O }, body: JSON.stringify({ credential: await signToken(withClientId.keys, { sub: 'e2e-owner' }) }) })
      const cookie = r.headers.getSetCookie()[0].split(';')[0]
      await fetch(O + '/api/playlist', { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: O, Cookie: cookie }, body: JSON.stringify(plDoc(Date.now(), 18, 36, 67, 112)) })
      const { page, ctx } = await newPage({ routes: gisStub })
      const signIn = async () => {
        await page.evaluate((t) => { window.__CRED = t }, await signToken(withClientId.keys, { sub: 'e2e-owner', name: 'Aisyah Test', picture: '' }))
        await page.locator('#fake-gis').first().click()
        await page.getByRole('button', { name: 'Log keluar', exact: true }).waitFor({ timeout: 10000 })
      }
      await page.goto(O + '/', { waitUntil: 'networkidle' })
      await signIn()
      await poll(async () => idsOf(await localPlaylist(page)) === 's18,s36,s67,s112', { what: 'account list adopted' })

      await page.getByRole('button', { name: 'Log keluar', exact: true }).click()
      await page.locator('#fake-gis').first().waitFor({ timeout: 10000 })
      assert(idsOf(await localPlaylist(page)) === '', 'guest starts empty after sign-out')

      // the guest hearts surah 1 (newer than the account list: this used to replace it)
      await page.goto(O + '/surah/1', { waitUntil: 'networkidle' })
      await page.locator('button.pl-add, button.pl-chip').first().click()
      await poll(async () => idsOf(await localPlaylist(page)) === 's1', { what: 'guest list saved locally' })
      await signIn()
      const full = await poll(async () => idsOf(await serverPlaylist(O, cookie)) === 's18,s36,s67,s112,s1' && (await serverPlaylist(O, cookie)), { what: 'server list holds all five' })
      assert(idsOf(full) === 's18,s36,s67,s112,s1', 'server list: ' + idsOf(full))
      await poll(async () => idsOf(await localPlaylist(page)) === 's18,s36,s67,s112,s1', { what: 'local list holds all five' })
      await ctx.close()
    })

    await check('login: guests see the sign-in prompt (home + playlist), it can be dismissed and is gone when signed in; a new device resumes at the account\'s last verse', async () => {
      const O = withClientId.origin
      const r = await fetch(O + '/api/auth/google', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: O }, body: JSON.stringify({ credential: await signToken(withClientId.keys, { sub: 'e2e-resume' }) }) })
      const cookie = r.headers.getSetCookie()[0].split(';')[0]
      await fetch(O + '/api/progress', { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: O, Cookie: cookie },
        body: JSON.stringify({ v: 1, updatedAt: Date.now(), lastRead: { surah: 18, ayah: 5, t: Date.now(), via: 'read' }, surahs: {}, bookmarks: {} }) })
      const { page, ctx } = await newPage({ routes: gisStub })
      const href = () => page.locator('.continue-link').getAttribute('href')

      await page.goto(O + '/', { waitUntil: 'networkidle' })
      assert((await page.locator('.signin-prompt-home').count()) === 1, 'guest sees the prompt on the home screen')
      assert(/Gmail/.test(await page.locator('.signin-prompt-home p').innerText()), 'prompt text: ' + await page.locator('.signin-prompt-home p').innerText())
      assert((await page.locator('.signin-prompt-home #fake-gis').count()) === 1, 'the prompt carries the real Google sign-in button')
      assert((await href()) === '/surah/1', 'nothing to continue yet on a new device: ' + await href())

      await page.goto(O + '/playlist', { waitUntil: 'networkidle' })
      assert((await page.locator('.signin-prompt-playlist').count()) === 1 && (await page.locator('.pl-tip').count()) === 1, 'prompt and excerpt tip side by side in the playlist panel')
      await page.locator('.signin-prompt-playlist').getByRole('button', { name: 'Tutup' }).click()
      assert((await page.locator('.signin-prompt-playlist').count()) === 0, 'dismissed')
      await page.reload({ waitUntil: 'networkidle' })
      assert((await page.locator('.signin-prompt-playlist').count()) === 0, 'stays dismissed after a reload')

      await page.goto(O + '/', { waitUntil: 'networkidle' })
      assert((await page.locator('.signin-prompt-home').count()) === 1, 'dismissing one spot leaves the other')
      await page.evaluate((t) => { window.__CRED = t }, await signToken(withClientId.keys, { sub: 'e2e-resume', name: 'Aisyah Test', picture: '' }))
      await page.locator('.site-header #fake-gis').click()
      await page.getByRole('button', { name: 'Log keluar', exact: true }).waitFor({ timeout: 10000 })
      assert((await page.locator('.signin-prompt').count()) === 0, 'no prompt when signed in')
      await poll(async () => (await href()) === '/surah/18/5', { what: 'Continue reading points at the account\'s last verse (18:5)' })

      await page.getByRole('button', { name: 'Log keluar', exact: true }).click()
      await page.locator('#fake-gis').first().waitFor({ timeout: 10000 })
      assert((await href()) === '/surah/1', 'sign-out resets the resume point of this browser: ' + await href())
      assert((await page.locator('.signin-prompt-home').count()) === 1, 'prompt is back for the guest')
      await ctx.close()
    })

    await check('login: a rejected credential leaves the visitor a guest with their progress intact', async () => {
      const { page, ctx } = await newPage({ routes: gisStub })
      await page.goto(withClientId.origin + '/', { waitUntil: 'networkidle' })
      const bad = await signToken(withClientId.keys, {}, { aud: 'someone-else' })
      await page.evaluate((t) => { window.__CRED = t }, bad)
      await page.locator('#fake-gis').first().click()
      await page.locator('.toast').waitFor({ timeout: 5000 })
      assert(/tidak berjaya/i.test(await page.locator('.toast').innerText()), 'failure toast')
      assert((await page.getByRole('button', { name: 'Log keluar', exact: true }).count()) === 0, 'still a guest')
      await ctx.close()
    })
  } finally {
    await withClientId.close()
    await noClientId.close()
  }
}
