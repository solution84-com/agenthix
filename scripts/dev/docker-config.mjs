#!/usr/bin/env node
// A Docker client configuration without a credential helper, for the scripts' own Docker commands.
//
// A configuration that names a credential helper (`"credsStore": "desktop"` on Docker Desktop) can leave a Docker
// command run with no terminal waiting for ever on the helper. The images the scripts pull are public, so they need
// no credentials: this makes a folder whose config.json is the person's own without `credsStore`, `credHelpers` and
// `auths`, and links in their contexts, CLI plugins and buildx builders so the same daemon and builder are used.
//
//   node scripts/dev/docker-config.mjs    prints the folder to set DOCKER_CONFIG to, or nothing when none is needed
//
// Nothing is needed when DOCKER_CONFIG is already set (the caller's choice is kept) or the configuration names no
// credential helper.

import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const LINKED = ['contexts', 'cli-plugins', 'buildx']

/**
 * The folder at `dir`, made 0700 if missing. One already there is used only when it is a real folder (not a link)
 * owned by `uid` with mode 0700: in a shared temporary folder another user could have made it first, and its
 * config.json and cli-plugins decide which daemon is used and what code runs.
 */
export function ownFolder(dir, uid) {
  try {
    mkdirSync(dir, { mode: 0o700 })
  } catch (err) {
    if (err.code !== 'EEXIST') throw err
  }
  const st = lstatSync(dir)
  if (!st.isDirectory() || st.uid !== uid || (st.mode & 0o777) !== 0o700) {
    throw new Error(`${dir} is not a folder of this user's own with mode 0700, so it is not used for Docker's configuration; remove it, or set DOCKER_CONFIG`)
  }
  return dir
}

/** The folder to set DOCKER_CONFIG to, made or refreshed, or null when the configuration in use needs none. */
export function dockerConfigWithoutHelper({ env = process.env, home = homedir(), tmp = tmpdir(), uid = userInfo().uid } = {}) {
  if (env.DOCKER_CONFIG) return null
  const source = join(home, '.docker')
  let config
  try {
    config = JSON.parse(readFileSync(join(source, 'config.json'), 'utf8'))
  } catch {
    return null
  }
  if (!config.credsStore && !config.credHelpers) return null
  const { credsStore: _store, credHelpers: _helpers, auths: _auths, ...kept } = config
  const dir = ownFolder(join(tmp, `docker-config-no-helper-${uid}`), uid)
  const next = join(dir, `config.json.${process.pid}`)
  writeFileSync(next, `${JSON.stringify(kept, null, 2)}\n`, { mode: 0o600 })
  renameSync(next, join(dir, 'config.json'))
  for (const name of LINKED) {
    const link = join(dir, name)
    // Only this user can write in the folder, so whatever is there is theirs: Docker may have made a real folder
    // where a link was missing.
    rmSync(link, { force: true, recursive: true })
    if (existsSync(join(source, name))) {
      try {
        symlinkSync(join(source, name), link)
      } catch (err) {
        if (err.code !== 'EEXIST') throw err // another run linked it first
      }
    }
  }
  return dir
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = dockerConfigWithoutHelper()
  if (dir) console.log(dir)
}
