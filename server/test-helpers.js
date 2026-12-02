// Test-only helpers: a locally generated Google-style keypair/JWKS and signed ID tokens.
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose'

export const CLIENT_ID = 'test-client-id.apps.googleusercontent.com'

export async function makeKeys(kid = 'k1') {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwk = { ...(await exportJWK(publicKey)), kid, alg: 'RS256', use: 'sig' }
  return { privateKey, kid, jwks: createLocalJWKSet({ keys: [jwk] }) }
}

/** Sign an ID token like Google would. Override any claim; `exp` is seconds from now (negative = already expired). */
export async function signToken(keys, claims = {}, { exp = 3600, iss = 'https://accounts.google.com', aud = CLIENT_ID } = {}) {
  const t = Math.floor(Date.now() / 1000)
  return new SignJWT({ name: 'Aisyah Test', picture: 'https://lh3.googleusercontent.com/a/x', email: 'aisyah@example.com', email_verified: true, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: keys.kid })
    .setIssuer(iss)
    .setAudience(aud)
    .setSubject(claims.sub ?? 'sub-aisyah')
    .setIssuedAt(t - 10)
    .setExpirationTime(t + exp)
    .sign(keys.privateKey)
}
