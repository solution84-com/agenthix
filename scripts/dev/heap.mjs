#!/usr/bin/env node
// Runs a command with Node's heap at least the given size, keeping a larger cap and every other option:
//
//   node scripts/dev/heap.mjs <MB> <command> [args…]
//
// hq's type check and build may need more heap than a machine that shares its memory between jobs gives a small one, so
// a cap below theirs is raised: Node takes the last --max-old-space-size it is given.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** NODE_OPTIONS with its heap cap at least `mb`. */
export function raisedHeap(options, mb) {
  const given = String(options ?? '').trim()
  const caps = [...given.matchAll(/--max-old-space-size=(\d+)/g)].map((m) => Number(m[1]))
  if (caps.length && caps[caps.length - 1] >= mb) return given
  return [given, `--max-old-space-size=${mb}`].filter(Boolean).join(' ')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mb, command, ...args] = process.argv.slice(2)
  if (!/^\d+$/.test(mb ?? '') || !command) {
    console.error('usage: node scripts/dev/heap.mjs <MB> <command> [args…]')
    process.exit(2)
  }
  const r = spawnSync(command, args, { stdio: 'inherit', env: { ...process.env, NODE_OPTIONS: raisedHeap(process.env.NODE_OPTIONS, Number(mb)) } })
  process.exit(r.status ?? 1)
}
