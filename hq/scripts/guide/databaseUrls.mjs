// The guide databases' names and addresses, shared by with-guide-db.mjs and the sample
// organisation's seed. Pure: nothing here reads a file, the environment or the network.

import { createDecipheriv } from 'node:crypto'
import { join } from 'node:path'

export const HQ_GUIDE_DB_NAME = 'agenthix_guide'
export const SITE_GUIDE_DB_NAME = 'agenthix_site_guide'

/** The same server and credentials as `baseUrl`, with only the database name swapped. */
export function urlWithDatabase(baseUrl, name) {
  const u = new URL(baseUrl)
  u.pathname = `/${name}`
  return u.toString()
}

/** The database name as Postgres sees it, after the URL's own encoding round trip. */
export function databaseNameOf(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ''))
}

/** Throws unless `url` names a database ending in `_guide`, so a destructive step can never reach other data. */
export function assertGuideDatabase(url, what) {
  let name
  try {
    name = databaseNameOf(url)
  } catch {
    throw new Error(`refusing to run: the ${what} database address is not a URL.`)
  }
  if (!name.endsWith('_guide')) {
    throw new Error(`refusing to run: the ${what} database "${name}" does not end in "_guide".`)
  }
  return name
}

/**
 * The key the guide hq runs with. The seed never falls back to hq/.env.server's: an hq started with another key could
 * not read what the seed stored.
 */
export function assertGuideSecretsKey(env) {
  const key = env.SECRETS_MASTER_KEY
  if (!key) {
    throw new Error('SECRETS_MASTER_KEY is not set. Set it to the key the guide HQ runs with; the seed does not read hq/.env.server for it. Nothing was changed.')
  }
  return key
}

/**
 * Whether `key` is the one hq sealed a row with. `row` is the value of the signing key's row, which hq makes the first
 * time it starts and seals with its own key (`{ privatePkcs8Enc: 'iv.tag.ciphertext' }`, base64, AES-256-GCM).
 * `'opens'`: it is hq's. `'differs'`: hq's row does not open with it, so hq runs with another key. `'unchecked'`: there
 * is no row yet, or it is not in a form this can read, so nothing is known either way.
 */
export function sealedRowCheck(row, key) {
  let sealed
  try {
    sealed = JSON.parse(row ?? 'null')?.privatePkcs8Enc
  } catch {
    return 'unchecked'
  }
  const [iv, tag, ciphertext] = typeof sealed === 'string' ? sealed.split('.') : []
  if (!iv || !tag || !ciphertext) return 'unchecked'
  const raw = Buffer.from(key ?? '', 'base64')
  if (raw.length !== 32) return 'differs'
  try {
    const decipher = createDecipheriv('aes-256-gcm', raw, Buffer.from(iv, 'base64'), { authTagLength: 16 })
    decipher.setAuthTag(Buffer.from(tag, 'base64'))
    decipher.update(Buffer.from(ciphertext, 'base64'))
    decipher.final()
    return 'opens'
  } catch {
    return 'differs'
  }
}

/** The sentence the seed stops with when `sealedRowCheck` says `'differs'`. */
export const WRONG_SECRETS_KEY = 'SECRETS_MASTER_KEY is not the key the guide hq runs with: a row that hq sealed does not open with it, and what the seed stored would not open either. Set SECRETS_MASTER_KEY to the key hq was started with. Nothing was changed.'

/**
 * Where each app's guide database is. An explicit address wins (CI supplies both); otherwise it is the
 * developer's own dev address with the database name swapped.
 */
export function guideUrls({ env, hqDevUrl, siteDevUrl }) {
  const hq = env.GUIDE_HQ_DATABASE_URL
    ?? (hqDevUrl ? urlWithDatabase(hqDevUrl, env.GUIDE_HQ_DB_NAME ?? HQ_GUIDE_DB_NAME) : null)
  const site = env.GUIDE_SITE_DATABASE_URL
    ?? (siteDevUrl ? urlWithDatabase(siteDevUrl, env.GUIDE_SITE_DB_NAME ?? SITE_GUIDE_DB_NAME) : null)
  if (!hq) throw new Error('no address for the guide database of hq: set GUIDE_HQ_DATABASE_URL, or DATABASE_URL in hq/.env.server.')
  if (!site) throw new Error('no address for the guide database of the site: set GUIDE_SITE_DATABASE_URL, or DATABASE_URL in site/.env.server.')
  assertGuideDatabase(hq, 'hq')
  assertGuideDatabase(site, 'site')
  return { hq, site }
}

/**
 * Where hq keeps its own files while the guide's screenshots are made: the caller's HQ_STORAGE_ROOT if it set one,
 * otherwise a directory under the temporary one. Without it Infrastructure reads "Kept beside the build", which is
 * true of no installed HQ.
 */
export function guideStorageRoot(env, tmp) {
  return env.HQ_STORAGE_ROOT || join(tmp, 'agenthix-guide-hq-storage')
}
