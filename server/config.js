// Server configuration, read once from the environment. The Google Client ID is public by design;
// there is no client secret anywhere (ID-token flow).
import { homedir } from 'node:os'
import { join } from 'node:path'

const list = (s) => String(s ?? '').split(',').map((x) => x.trim()).filter(Boolean)

export function loadConfig(env = process.env) {
  const port = Number(env.HIFZ_API_PORT ?? 8097)
  return {
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : 8097,
    host: '127.0.0.1', // never exposed directly: Caddy reverse-proxies /api/* here
    googleClientId: (env.GOOGLE_CLIENT_ID ?? '').trim(), // empty -> login disabled
    dbPath: env.HIFZ_DB_PATH?.trim() || join(homedir(), '.local', 'share', 'hifz', 'hifz.db'),
    allowedOrigins: list(env.ALLOWED_ORIGINS ?? 'https://hifz.my,https://www.hifz.my'),
  }
}
