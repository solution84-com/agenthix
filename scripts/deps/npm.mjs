#!/usr/bin/env node
// Takes the npm updates every module's package.json already allows: `npm update --package-lock-only` in each module with
// a lockfile, so only lockfiles move and nothing is installed. A package.json that changes, or an update npm refuses (a
// peer conflict, for one), fails it, naming the module. Run by scripts/deps/update.sh; writes what moved, as JSON, to
// --out: the packages each module names, version to version, a count of the others, and each package a module names
// that npm left below the newest version its range allows (its lockfile's version against `npm outdated`'s wanted),
// which a person then takes or explains.
//   node scripts/deps/npm.mjs --out <file>
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const versionsOf = lock => new Map(Object.entries(lock.packages ?? {}).filter(([k]) => k.includes('node_modules/')).map(([k, v]) => [k, v.version]))

export function lockMoves(module, pkg, before, after) {
  const named = new Set(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.optionalDependencies }))
  const was = versionsOf(before)
  const now = versionsOf(after)
  const moves = []
  let others = 0
  for (const key of new Set([...was.keys(), ...now.keys()])) {
    if (was.get(key) === now.get(key)) continue
    const name = key.slice('node_modules/'.length)
    if (key.startsWith('node_modules/') && named.has(name) && was.has(key) && now.has(key)) {
      moves.push({ module, name, from: was.get(key), to: now.get(key) })
    } else others++
  }
  moves.sort((a, b) => a.name.localeCompare(b.name))
  return { moves, others }
}

/**
 * The packages whose version in the updated lockfile is below the newest their range allows, `npm outdated --json`'s
 * `wanted`. Its `current` is read from what is installed, which a lockfile-only update leaves behind, so the lockfile
 * says where each package is. A package more than one workspace uses comes as a list, one entry per dependent, each at
 * its own location; it is listed once, from the first entry left below.
 */
export function leftBelow(module, lock, outdated) {
  const locked = versionsOf(lock)
  // An entry's location is an absolute path; its lockfile key is the longest one that path ends with.
  const keys = [...locked.keys()].sort((a, b) => b.length - a.length)
  const keyOf = (name, location) => (location && keys.find(k => location === k || location.endsWith(`/${k}`))) || `node_modules/${name}`
  return Object.entries(outdated)
    .map(([name, v]) => (Array.isArray(v) ? v : [v])
      .map(e => ({ module, name, at: locked.get(keyOf(name, e.location)), newest: e.wanted }))
      .find(l => l.at && l.newest && l.at !== l.newest))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** `npm outdated --json`'s answer; one that reports an error (`{"error": …}`) fails, rather than reading as nothing outdated. */
export function parseOutdated(text) {
  const outdated = JSON.parse(text || '{}')
  if (outdated.error) throw new Error(`npm outdated failed: ${outdated.error.summary ?? JSON.stringify(outdated.error)}`)
  return outdated
}

/** `npm outdated` exits 1 when anything is outdated, its JSON on stdout either way. */
function outdatedIn(cwd) {
  let text
  try {
    text = execFileSync('npm', ['outdated', '--json'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (error) {
    if (!error.stdout) throw error
    text = error.stdout
  }
  return parseOutdated(text)
}

function main() {
  const out = process.argv[process.argv.indexOf('--out') + 1]
  if (!process.argv.includes('--out') || !out) throw new Error('Usage: node scripts/deps/npm.mjs --out <file>')
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
  const dirs = execFileSync('git', ['ls-files', '*package-lock.json'], { cwd: root, encoding: 'utf8' })
    .split('\n').filter(Boolean).map(f => path.dirname(f))
  const result = { moves: [], others: {}, left: [] }
  for (const dir of dirs) {
    const module = dir === '.' ? 'root' : dir
    const at = f => path.join(root, dir, f)
    // Held to what is committed, so nothing run before this (hq's install and compile) may change it either.
    const pkgText = execFileSync('git', ['show', `HEAD:${path.posix.join(dir, 'package.json')}`], { cwd: root, encoding: 'utf8' })
    const before = JSON.parse(fs.readFileSync(at('package-lock.json'), 'utf8'))
    console.error(`npm update in ${module}`)
    try {
      execFileSync('npm', ['update', '--package-lock-only', '--no-audit', '--no-fund'], { cwd: path.join(root, dir), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (error) {
      const said = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim().split('\n').slice(-25).join('\n')
      throw new Error(`${module}: npm refused the update (a peer conflict names the packages below):\n${said}`)
    }
    if (fs.readFileSync(at('package.json'), 'utf8') !== pkgText) {
      fs.writeFileSync(at('package.json'), pkgText)
      throw new Error(`${module}: package.json changed during the update; an update moves only the lockfile (its change was undone).`)
    }
    const after = JSON.parse(fs.readFileSync(at('package-lock.json'), 'utf8'))
    const { moves, others } = lockMoves(module, JSON.parse(pkgText), before, after)
    result.moves.push(...moves)
    if (others) result.others[module] = others
    result.left.push(...leftBelow(module, after, outdatedIn(path.join(root, dir))))
  }
  fs.writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main() } catch (error) { console.error(`npm: ${error.message}`); process.exit(1) }
}
