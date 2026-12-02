// Generates the site icon set + social preview image from the app logo.
//   node scripts/gen-brand-assets.mjs
// Output (public/): favicon.svg, favicon.ico, apple-touch-icon.png, icon-192.png, icon-512.png,
// icon-maskable-512.png, og-image.png.  Renders with the Playwright Chromium already on this machine.
// Logo geometry + colours are copied from src/components/Logo.jsx (gold #e0b862 on the app's --paper #0a1020);
// the Figtree wordmark font is src/assets/fonts/figtree-latin.woff2 (same as the header).
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = join(ROOT, 'public')
const NAVY = '#0a1020' // --paper (header background)
const GOLD = '#e0b862' // --accent

// The logo, 48x48 box — identical paths to Logo.jsx. `sw`/`sw2` = frame / book stroke widths
// (Logo.jsx uses 2 / 1.6; icons bump them slightly so the strokes survive 16-32px).
const logo = (sw = 2, sw2 = 1.6) =>
  `<g fill="none" stroke="${GOLD}" stroke-width="${sw}" stroke-linejoin="round">` +
  `<rect x="9" y="9" width="30" height="30" rx="2"/>` +
  `<rect x="9" y="9" width="30" height="30" rx="2" transform="rotate(45 24 24)"/></g>` +
  `<path d="M24 17.500c-3-2-6.500-2.200-9.500-1.200v14.700c3-.9 6.500-.8 9.500 1.200 3-2 6.500-2.100 9.500-1.200V16.300c-3-1-6.500-.8-9.500 1.200z" fill="${GOLD}" opacity=".16"/>` +
  `<path d="M24 17.500v14.700M24 17.500c-3-2-6.500-2.200-9.500-1.200v14.700c3-.9 6.500-.8 9.500 1.200 3-2 6.500-2.100 9.500-1.200V16.300c-3-1-6.500-.8-9.500 1.200z" fill="none" stroke="${GOLD}" stroke-width="${sw2}" stroke-linejoin="round"/>`

const scaled = (s, inner) => `<g transform="translate(24 24) scale(${s}) translate(-24 -24)">${inner}</g>`
const svg48 = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${body}</svg>`

// rounded tile (favicon / "any" icons) vs full-bleed square (apple-touch, maskable: the OS applies its own mask)
const tileSvg = svg48(`<rect width="48" height="48" rx="11" fill="${NAVY}"/>${scaled(0.92, logo(2.8, 2.2))}`)
const bleedSvg = (s) => svg48(`<rect width="48" height="48" fill="${NAVY}"/>${scaled(s, logo(2.2, 1.8))}`)

function findChromium() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  const cache = join(homedir(), '.cache/ms-playwright')
  for (const rel of ['chromium_headless_shell-1234/chrome-linux/headless_shell', 'chromium-1234/chrome-linux/chrome']) {
    if (existsSync(join(cache, rel))) return join(cache, rel)
  }
  return undefined
}

// Pack PNG buffers into an .ico (PNG-compressed entries, supported everywhere that matters).
function packIco(entries) {
  const head = Buffer.alloc(6)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(entries.length, 4)
  let offset = 6 + 16 * entries.length
  const dirs = entries.map(({ size, png }) => {
    const d = Buffer.alloc(16)
    d[0] = size >= 256 ? 0 : size
    d[1] = size >= 256 ? 0 : size
    d.writeUInt16LE(1, 4) // planes
    d.writeUInt16LE(32, 6) // bpp
    d.writeUInt32LE(png.length, 8)
    d.writeUInt32LE(offset, 12)
    offset += png.length
    return d
  })
  return Buffer.concat([head, ...dirs, ...entries.map((e) => e.png)])
}

const browser = await chromium.launch({ headless: true, executablePath: findChromium() })
try {
  const ctx = await browser.newContext({ deviceScaleFactor: 1 })
  const page = await ctx.newPage()

  const renderSvg = async (svg, size, { transparent = false } = {}) => {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(
      `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
    )
    return page.screenshot({ omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } })
  }

  await mkdir(PUBLIC, { recursive: true })
  const out = (name, buf) => writeFile(join(PUBLIC, name), buf)

  await out('favicon.svg', tileSvg + '\n')
  await out('apple-touch-icon.png', await renderSvg(bleedSvg(0.8), 180))
  await out('icon-192.png', await renderSvg(tileSvg, 192, { transparent: true }))
  await out('icon-512.png', await renderSvg(tileSvg, 512, { transparent: true }))
  await out('icon-maskable-512.png', await renderSvg(bleedSvg(0.68), 512)) // star points stay inside the 80% safe circle
  const ico = []
  for (const size of [16, 32, 48]) ico.push({ size, png: await renderSvg(tileSvg, size, { transparent: true }) })
  await out('favicon.ico', packIco(ico))

  // Social preview: 1200x630, rendered from an HTML template (Figtree wordmark).
  await page.setViewportSize({ width: 1200, height: 630 })
  const tpl = join(ROOT, 'scripts', 'og-image.template.html')
  await page.goto(pathToFileURL(tpl).href)
  await page.evaluate(() => document.fonts.ready)
  await out('og-image.png', await page.screenshot({ clip: { x: 0, y: 0, width: 1200, height: 630 } }))
  // Optional size squeeze (smooth gradients bloat a truecolour PNG; link previews want < 300 KB).
  // Uses ImageMagick when present; the un-squeezed file is still valid if it isn't.
  try {
    const f = join(PUBLIC, 'og-image.png')
    execFileSync('convert', [f, '-colors', '256', '-dither', 'FloydSteinberg', 'PNG8:' + f], { stdio: 'ignore' })
  } catch { console.warn('ImageMagick `convert` not available: og-image.png left as truecolour') }
  console.log('brand assets written to', PUBLIC)
} finally {
  await browser.close()
}
