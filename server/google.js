// Google ID-token verification. The key source is a parameter: production passes
// createRemoteJWKSet(GOOGLE_JWKS_URL), tests pass a local JWK set. There is no switch that skips verification.
import { createRemoteJWKSet, jwtVerify } from 'jose'

export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs'
export const GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com']
const CLOCK_TOLERANCE_S = 30

export const googleJwks = () => createRemoteJWKSet(new URL(GOOGLE_JWKS_URL))

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')

/** Google profile photos only: https on *.googleusercontent.com, else dropped (the UI then shows an initial). */
export function safePictureUrl(v) {
  try {
    const u = new URL(str(v, 512))
    return u.protocol === 'https:' && !u.username && !u.password && u.hostname.endsWith('.googleusercontent.com') ? u.href : ''
  } catch {
    return ''
  }
}

/**
 * @param {{ clientId: string, jwks: Parameters<typeof jwtVerify>[1] }} opts
 * @returns {(credential: string) => Promise<{ sub: string, name: string, picture: string, email: string, emailVerified: boolean }>}
 * The returned function throws when the token is not valid for this client.
 */
export function createGoogleVerifier({ clientId, jwks }) {
  if (!clientId) throw new Error('createGoogleVerifier needs a clientId')
  return async (credential) => {
    const { payload } = await jwtVerify(credential, jwks, {
      algorithms: ['RS256'],
      issuer: GOOGLE_ISSUERS,
      audience: clientId,
      clockTolerance: CLOCK_TOLERANCE_S,
    })
    if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('token has no sub')
    return {
      sub: payload.sub,
      name: str(payload.name, 200),
      picture: safePictureUrl(payload.picture),
      email: str(payload.email, 320),
      emailVerified: payload.email_verified === true,
    }
  }
}
