// The migration check's last step: an app's row counts before and after this working tree's migrations
// (counts.sql's `<table>|<rows>` and `<table>|seeded|<rows>` lines), compared. No table may have lost a row or gone,
// but for a table a new migration of the app drops in a commit marked breaking (narrowing.mjs, `droppedAsBreaking`):
// that one may be gone, and nothing else about it is excused. A table still there with fewer rows fails, marked or not.
//
//   node scripts/migration-check/compare.mjs <release> <app> <before> <after>
//       prints each table accepted as gone, and exits 1 after listing each loss
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { droppedAsBreaking, newMigrations } from './narrowing.mjs'

/** counts.sql's lines as a map from `<table>` or `<table>|seeded` to its count. */
export function parseCounts(text) {
  const counts = new Map()
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const parts = line.split('|')
    if (parts.length === 3 && parts[1] === 'seeded') counts.set(`${parts[0]}|seeded`, Number(parts[2]))
    else if (parts.length === 2) counts.set(parts[0], Number(parts[1]))
  }
  return counts
}

/** Each loss, as a line; a table in `dropped` (names) may be gone, both its counts with it. */
export function lostRows(beforeText, afterText, dropped = []) {
  const before = parseCounts(beforeText)
  const after = parseCounts(afterText)
  const accepted = new Set(dropped)
  const lost = []
  for (const [key, n] of before) {
    const table = key.replace(/\|seeded$/, '')
    if (!after.has(key)) {
      if (!accepted.has(table)) lost.push(`${key}: ${n} before, no table after`)
    } else if (after.get(key) < n) lost.push(`${key}: ${n} before, ${after.get(key)} after`)
  }
  return lost
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [release, app, beforeFile, afterFile] = process.argv.slice(2)
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
  const git = (args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' })
  const drops = droppedAsBreaking(newMigrations(git, release, { tree: true }), (file) => readFileSync(join(root, file), 'utf8'), app)
  const before = readFileSync(beforeFile, 'utf8')
  const after = parseCounts(readFileSync(afterFile, 'utf8'))
  for (const { table, file } of drops) {
    if (parseCounts(before).has(table) && !after.has(table)) console.log(`${table}: gone, dropped by ${file}, whose commit is marked breaking`)
  }
  const lost = lostRows(before, readFileSync(afterFile, 'utf8'), drops.map((d) => d.table))
  if (lost.length) {
    console.error(lost.join('\n'))
    process.exit(1)
  }
}
