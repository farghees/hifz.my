import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

// Use the Playwright-cached Chromium that is already on this machine (no download).
function findChromium() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  const cache = join(homedir(), '.cache/ms-playwright')
  for (const rel of ['chromium_headless_shell-1234/chrome-linux/headless_shell', 'chromium-1234/chrome-linux/chrome']) {
    if (existsSync(join(cache, rel))) return join(cache, rel)
  }
  return undefined // let playwright resolve its own
}

export const BASE = process.env.E2E_BASE ?? 'http://127.0.0.1:4179/full'

export const launch = () => chromium.launch({ headless: true, executablePath: findChromium(), args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
