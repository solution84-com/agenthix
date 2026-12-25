// Started by setup.mjs beside a test run: waits until the run has ended, then removes the containers and networks it
// made. Ended by its own teardown, the run is over: it looks until nothing is left, three times at most. Ended any
// other way, a `docker run` already under way may still make one, so it looks until several looks in a row find
// nothing; the run's own `docker` starts no more by then (setup.mjs), and stays in place to refuse.
import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { LABEL } from './setup.mjs'

const [docker, dir, id] = process.argv.slice(2)
const QUIET_LOOKS = 5
const LONGEST_MS = 120_000

function ask(args) {
  const r = spawnSync(docker, args, { encoding: 'utf8', timeout: 30_000 })
  return { ok: r.status === 0, lines: (r.stdout ?? '').split('\n').filter(Boolean) }
}

function prefixes() {
  try {
    return readFileSync(join(dir, 'prefixes'), 'utf8').split('\n').filter((p) => /^[a-z][a-z0-9-]{3,}-$/.test(p))
  } catch {
    return []
  }
}

/** Removes what the run made and is there now; whether Docker answered and there was nothing. */
function look() {
  const mine = (args, name) => {
    const labelled = ask([...args, '--no-trunc', '--filter', `label=${LABEL}=${id}`, '--format', '{{.ID}}'])
    const all = ask([...args, '--no-trunc', '--format', `{{.ID}}\t{{.${name}}}`])
    const own = prefixes()
    const named = all.lines.map((l) => l.split('\t')).filter(([, n = '']) => own.some((p) => n.startsWith(p))).map(([i]) => i)
    return { ok: labelled.ok && all.ok, ids: [...new Set([...labelled.lines, ...named])] }
  }
  const containers = mine(['ps', '-a'], 'Names')
  if (containers.ids.length) ask(['rm', '-f', ...containers.ids])
  const networks = mine(['network', 'ls'], 'Name')
  for (const n of networks.ids) ask(['network', 'rm', n])
  return containers.ok && networks.ok && containers.ids.length + networks.ids.length === 0
}

let said = ''
for await (const chunk of process.stdin) said += chunk
try {
  writeFileSync(join(dir, 'ended'), '')
} catch { /* the temporary folder was cleared: what the run made is still removed by its label */ }
if (said === 'finished') {
  for (let looks = 0; looks < 3 && !look(); looks++);
  rmSync(dir, { recursive: true, force: true })
} else for (let quiet = 0, end = Date.now() + LONGEST_MS; quiet < QUIET_LOOKS && Date.now() < end;) {
  quiet = look() ? quiet + 1 : 0
  await sleep(1000)
}
