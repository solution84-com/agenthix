#!/usr/bin/env node
import fs from 'node:fs'
import { run } from './run.js'
import { nodeFiles, nodeStdin } from './system.js'

const version = (JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version

process.exitCode = await run(process.argv.slice(2), {
  env: process.env,
  files: nodeFiles,
  stdin: nodeStdin,
  fetch: (url, init) => fetch(url, init),
  out: text => process.stdout.write(`${text}\n`),
  err: text => process.stderr.write(`${text}\n`),
  version,
})
