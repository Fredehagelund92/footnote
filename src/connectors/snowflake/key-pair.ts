/*
  Key-pair sign-in to Snowflake's SQL API: the token (a JWT, RS256) each request carries, signed
  with the private key of a Snowflake user that holds the matching public key. The key comes from
  the source's secret only (`ctx.secret`), lives in memory for one piece of work, and is never
  logged, returned or put in a warning: what leaves this file is the signed token, which goes
  only to the account address.

  The token's issuer names the public key by its fingerprint: the SHA-256 of the key in DER
  (SubjectPublicKeyInfo), in base64, as Snowflake's docs compute it with OpenSSL and as DESCRIBE
  USER shows it in RSA_PUBLIC_KEY_FP. Web Crypto derives it from the private key, so an
  administrator gives one secret. Signing is pure computation: a connector imports no Node module.
*/

/** How long a token is good for, in seconds: Snowflake takes at most an hour. */
export const TOKEN_SECONDS = 3_540

const pkcs8 = /^\s*-----BEGIN PRIVATE KEY-----([A-Za-z0-9+/=\s]+)-----END PRIVATE KEY-----\s*$/
const encrypted = /-----BEGIN ENCRYPTED PRIVATE KEY-----/
const pkcs1 = /-----BEGIN RSA PRIVATE KEY-----/

/** Why a private key cannot sign: encrypted, in the older RSA form, or not a key at all. */
export type KeyProblem = 'encrypted' | 'pkcs1' | 'not_a_key'

/** A private key that signs, with the fingerprint of its public key. */
export interface SigningKey {
  readonly key: CryptoKey
  /** `SHA256:` and the base64 of the public key's digest, as Snowflake names it. */
  readonly fingerprint: string
}

const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const

const base64 = (bytes: Uint8Array) => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}
const base64Url = (bytes: Uint8Array) =>
  base64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const encodeJson = (value: object) => base64Url(new TextEncoder().encode(JSON.stringify(value)))

/** What a key in PEM is, before it is imported: PKCS #8, unencrypted, or why not. */
export function keyProblem(text: string): KeyProblem | null {
  if (encrypted.test(text)) return 'encrypted'
  if (pkcs1.test(text)) return 'pkcs1'
  return pkcs8.test(text) ? null : 'not_a_key'
}

/** The private key and its public key's fingerprint; a problem when it cannot sign. */
export async function signingKey(text: string): Promise<SigningKey | KeyProblem> {
  const problem = keyProblem(text)
  if (problem) return problem
  const body = pkcs8.exec(text)![1]!.replace(/\s+/g, '')
  let der: Uint8Array<ArrayBuffer>
  try {
    const binary = atob(body)
    der = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index++) der[index] = binary.charCodeAt(index)
  } catch {
    return 'not_a_key'
  }
  const subtle = globalThis.crypto.subtle
  try {
    const key = await subtle.importKey('pkcs8', der, algorithm, true, ['sign'])
    // The public key is the private key's modulus and exponent.
    const { n, e } = await subtle.exportKey('jwk', key)
    const publicKey = await subtle.importKey('jwk', { kty: 'RSA', n, e }, algorithm, true, [
      'verify',
    ])
    const spki = new Uint8Array(await subtle.exportKey('spki', publicKey))
    const digest = new Uint8Array(await subtle.digest('SHA-256', spki))
    return { key, fingerprint: `SHA256:${base64(digest)}` }
  } catch {
    // Not an RSA key, or not one Web Crypto reads.
    return 'not_a_key'
  }
}

/**
 * The name a token gives the account and the user: both in capitals, a dot in the account
 * written as a hyphen, as Snowflake's docs say.
 */
export function qualifiedUser(account: string, user: string): string {
  return `${account.toUpperCase().replaceAll('.', '-')}.${user.toUpperCase()}`
}

/** The signed token for one piece of work: issued by the user's key, good for under an hour. */
export async function signedToken(
  key: SigningKey,
  { account, user, now }: { account: string; user: string; now: Date },
): Promise<string> {
  const issuedAt = Math.floor(now.getTime() / 1000)
  const subject = qualifiedUser(account, user)
  const claims = {
    iss: `${subject}.${key.fingerprint}`,
    sub: subject,
    iat: issuedAt,
    exp: issuedAt + TOKEN_SECONDS,
  }
  const unsigned = `${encodeJson({ alg: 'RS256', typ: 'JWT' })}.${encodeJson(claims)}`
  const signature = await globalThis.crypto.subtle.sign(
    algorithm,
    key.key,
    new TextEncoder().encode(unsigned),
  )
  return `${unsigned}.${base64Url(new Uint8Array(signature))}`
}
