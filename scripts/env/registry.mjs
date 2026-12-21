#!/usr/bin/env node
// The registry of the platform's environment settings (scripts/env/registry.json) and the example files generated
// from it. Each example lists its names with what they are; the registry also says which files read them, so a name
// the code reads that the registry lacks is found.
//
//   node scripts/env/registry.mjs            checks: every example as the registry generates it, every name read there
//   node scripts/env/registry.mjs --write    writes the examples from the registry
//
// It covers the front door so far; hq's, the site's, the relay's and the maintainers' files are still written by hand.

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const KINDS = new Set(['setting', 'secret'])
const WRITERS = new Set(['person', 'install', 'dev-script', 'image', 'host-service'])

export function readRegistry(root = ROOT) {
  return JSON.parse(readFileSync(join(root, 'scripts/env/registry.json'), 'utf8'))
}

const comment = (line) => (line ? `# ${line}` : '#')

/** An example file's text, as the registry describes it. */
export function exampleText(example) {
  const out = [...example.header.map(comment)]
  for (const entry of example.names) {
    if (!entry.withPrevious) out.push('')
    out.push(...entry.description.map(comment), `${entry.name}=${entry.default ?? ''}`)
  }
  return `${out.join('\n')}\n`
}

/**
 * The names a file reads from its environment: `${NAME}` in a compose file or a shell script, `{$NAME}` and
 * `{env.NAME}` in a Caddyfile, `process.env.NAME` and `env.NAME` in code.
 */
export function namesRead(text) {
  const names = new Set()
  for (const re of [/\$\{([A-Z][A-Z0-9_]*)/g, /\{\$([A-Z][A-Z0-9_]*)/g, /\{env\.([A-Z][A-Z0-9_]*)\}/g, /\benv\.([A-Z][A-Z0-9_]*)\b/g]) {
    for (const m of text.matchAll(re)) names.add(m[1])
  }
  return names
}

/** What is wrong with the registry against the tree, in words; empty when nothing is. */
export function problems(registry, read = (file) => readFileSync(join(ROOT, file), 'utf8')) {
  const out = []
  for (const example of registry.examples) {
    const seen = new Set()
    for (const entry of example.names) {
      const at = `${example.file}: ${entry.name}`
      if (seen.has(entry.name)) out.push(`${at} is listed twice`)
      seen.add(entry.name)
      if (!KINDS.has(entry.kind)) out.push(`${at} has kind "${entry.kind}", not one of ${[...KINDS].join(', ')}`)
      if (!WRITERS.has(entry.writtenBy)) out.push(`${at} is written by "${entry.writtenBy}", not one of ${[...WRITERS].join(', ')}`)
      if (typeof entry.required !== 'boolean') out.push(`${at} does not say whether it is required`)
      if (entry.kind === 'secret' && entry.default) out.push(`${at} is a secret with a default`)
    }
    let committed = null
    try {
      committed = read(example.file)
    } catch {
      out.push(`${example.file} is missing: run node scripts/env/registry.mjs --write`)
    }
    if (committed !== null && committed !== exampleText(example)) {
      out.push(`${example.file} differs from what the registry generates: change scripts/env/registry.json, then run node scripts/env/registry.mjs --write`)
    }
    const listed = new Set(example.names.map((e) => e.name))
    for (const file of example.reads) {
      for (const name of namesRead(read(file))) {
        if (!listed.has(name)) out.push(`${file} reads ${name}, which ${example.file} does not list: add it to scripts/env/registry.json`)
      }
    }
  }
  return out
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const registry = readRegistry()
  if (process.argv.includes('--write')) {
    for (const example of registry.examples) writeFileSync(join(ROOT, example.file), exampleText(example))
  }
  const found = problems(registry)
  for (const p of found) console.error(p)
  if (found.length > 0) process.exit(1)
  console.log(`env registry: ${registry.examples.length} example(s) as generated, every name they read listed`)
}
