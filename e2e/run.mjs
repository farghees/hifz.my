// End-to-end checks against a running build (default http://127.0.0.1:4179, see `npm run preview`).
// Real network: it talks to api.qurancdn.com + download.quranicaudio.com; audio is muted.
// Suites run one after another (audio timing checks must not compete for CPU/network).
// E2E_ONLY="regex" runs only the checks whose name matches.
import { browser, results, t0 } from './helpers.mjs'
import arfont from './suite-arfont.mjs'
import audio from './suite-audio.mjs'
import excerpt from './suite-excerpt.mjs'
import i18n from './suite-i18n.mjs'
import intro from './suite-intro.mjs'
import login from './suite-login.mjs'
import misc from './suite-misc.mjs'
import r2 from './suite-r2.mjs'
import statics from './suite-static.mjs'
import tajweed from './suite-tajweed.mjs'

await statics()
await arfont()
await audio()
await intro()
await r2()
await excerpt()
await misc()
await tajweed()
await login()
await i18n()

await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed in ${((Date.now() - t0) / 1000).toFixed(0)}s`)
process.exit(failed.length ? 1 : 0)
