import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TAJWEED_RULES } from './tajweed.js'

// WCAG contrast of every --tj-N colour (src/styles/tokens.css) against every surface a tajweed letter can sit on, in both themes,
// plus the lighter current-word wash used while colours are on (--tj-hl-pct of --gold-fill over the ayah wash).
const css = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8')
const block = (re) => { const m = re.exec(css); if (!m) throw new Error('theme block not found'); return m[1] }
const THEMES = { dark: block(/:root,\s*:root\[data-theme='dark'\] \{([\s\S]*?)\n\}/), light: block(/:root\[data-theme='light'\] \{([\s\S]*?)\n\}/) }
const token = (b, name) => { const m = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(b); if (!m) throw new Error(`${name} missing`); return m[1] }
const lin = (c) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16))); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const mix = (fg, bg, p) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(fg.slice(i, i + 2), 16) * p + parseInt(bg.slice(i, i + 2), 16) * (1 - p)).toString(16).padStart(2, '0')).join('')

describe.each(Object.keys(THEMES))('tajweed colours, %s theme', (theme) => {
  const b = THEMES[theme]
  const surfaces = ['--paper', '--paper-2', '--surface', '--wash'].map((n) => token(b, n))
  const pct = Number(/--tj-hl-pct:\s*(\d+)%/.exec(b)[1]) / 100
  const highlight = mix(token(b, '--gold-fill'), token(b, '--wash'), pct)
  it('defines one colour per rule', () => {
    TAJWEED_RULES.forEach((_, i) => token(b, `--tj-${i}`))
    expect(new Set(TAJWEED_RULES.map((_, i) => token(b, `--tj-${i}`))).size).toBe(TAJWEED_RULES.length)
  })
  it('every colour reaches 4.5:1 on paper, paper-2, surface and the current-ayah wash', () => {
    const low = []
    TAJWEED_RULES.forEach((r, i) => surfaces.forEach((s) => { const c = ratio(token(b, `--tj-${i}`), s); if (c < 4.5) low.push(`${r.key} ${c.toFixed(2)}`) }))
    expect(low).toEqual([])
  })
  it('every colour reaches 4.5:1 on the lighter current-word highlight', () => {
    const low = TAJWEED_RULES.map((r, i) => [r.key, ratio(token(b, `--tj-${i}`), highlight)]).filter(([, c]) => c < 4.5)
    expect(low).toEqual([])
  })
})
