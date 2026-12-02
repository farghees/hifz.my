import { describe, expect, it } from 'vitest'
import { createGoogleVerifier, safePictureUrl } from './google.js'
import { CLIENT_ID, makeKeys, signToken } from './test-helpers.js'

// RSA key generation is slow on this box, so the keypairs are made once.
const keys = await makeKeys('k1')
const attacker = await makeKeys('k1') // same kid, different key material
const verify = createGoogleVerifier({ clientId: CLIENT_ID, jwks: keys.jwks })

describe('Google ID-token verifier', () => {
  it('accepts a good token and returns the profile keyed on sub', async () => {
    const profile = await verify(await signToken(keys, { sub: '1234567890' }))
    expect(profile).toEqual({ sub: '1234567890', name: 'Aisyah Test', picture: 'https://lh3.googleusercontent.com/a/x', email: 'aisyah@example.com', emailVerified: true })
  })
  it('accepts the bare accounts.google.com issuer too', async () => {
    await expect(verify(await signToken(keys, {}, { iss: 'accounts.google.com' }))).resolves.toMatchObject({ sub: 'sub-aisyah' })
  })
  it('rejects a token minted for another client (wrong aud)', async () => {
    await expect(verify(await signToken(keys, {}, { aud: 'someone-else.apps.googleusercontent.com' }))).rejects.toThrow()
  })
  it('rejects the wrong issuer', async () => {
    await expect(verify(await signToken(keys, {}, { iss: 'https://evil.example.com' }))).rejects.toThrow()
  })
  it('rejects an expired token (beyond the small clock tolerance)', async () => {
    await expect(verify(await signToken(keys, {}, { exp: -120 }))).rejects.toThrow()
  })
  it('tolerates a few seconds of clock skew', async () => {
    await expect(verify(await signToken(keys, {}, { exp: -5 }))).resolves.toBeTruthy()
  })
  it('rejects a token signed by a different key (bad signature)', async () => {
    await expect(verify(await signToken(attacker))).rejects.toThrow()
  })
  it('rejects a tampered payload', async () => {
    const [h, , s] = (await signToken(keys)).split('.')
    const forged = Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: 'victim', exp: 9999999999 })).toString('base64url')
    await expect(verify(`${h}.${forged}.${s}`)).rejects.toThrow()
  })
  it('rejects an unsigned (alg none) token', async () => {
    const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
    await expect(verify(`${b({ alg: 'none' })}.${b({ iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: 'x', exp: 9999999999 })}.`)).rejects.toThrow()
  })
  it('does not keep a non-https picture and treats email_verified as optional', async () => {
    const p = await verify(await signToken(keys, { picture: 'javascript:alert(1)', email_verified: undefined }))
    expect(p.picture).toBe('')
    expect(p.emailVerified).toBe(false)
  })
  it('refuses to build a verifier without a client id', () => {
    expect(() => createGoogleVerifier({ clientId: '', jwks: null })).toThrow()
  })
  it('keeps only https *.googleusercontent.com pictures', () => {
    expect(safePictureUrl('https://lh3.googleusercontent.com/a/x=s96-c')).toBe('https://lh3.googleusercontent.com/a/x=s96-c')
    for (const bad of [
      'http://lh3.googleusercontent.com/a/x', 'https://googleusercontent.com/a/x', 'https://evil.example/a.png',
      'https://evilgoogleusercontent.com/a.png', 'https://googleusercontent.com.evil.example/a.png', 'https://evil.example/.googleusercontent.com',
      'https://lh3.googleusercontent.com@evil.example/a.png', 'https://user:pw@lh3.googleusercontent.com/a', 'javascript:alert(1)', 'data:image/png;base64,AAAA', '', null, undefined, 42,
    ]) expect(safePictureUrl(bad), String(bad)).toBe('')
  })
})
