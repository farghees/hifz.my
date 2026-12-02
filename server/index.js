// Entry point: `node server/index.js` (see hifz-api.service). Config comes from the environment.
import { createServer } from 'node:http'
import { createApp } from './app.js'
import { loadConfig } from './config.js'
import { openDb } from './db.js'
import { createGoogleVerifier, googleJwks } from './google.js'

const config = loadConfig()
const db = openDb(config.dbPath)
const verifyGoogle = config.googleClientId ? createGoogleVerifier({ clientId: config.googleClientId, jwks: googleJwks() }) : null

const server = createServer(createApp({ config, db, verifyGoogle }))
server.requestTimeout = 15_000
server.headersTimeout = 10_000
server.listen(config.port, config.host, () => {
  console.log(`hifz-api listening on http://${config.host}:${config.port} (login ${verifyGoogle ? 'enabled' : 'disabled: GOOGLE_CLIENT_ID is empty'}, db ${config.dbPath})`)
})

const stop = () => server.close(() => { db.close(); process.exit(0) })
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
