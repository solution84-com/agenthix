#!/usr/bin/env node
/**
 * Checks the command-line client as a person installs it, after `npm run build`: packs it, installs the packed file
 * into an empty project, and runs its command with plain `node` — its version, and its help, which must open by
 * naming the host command. Nothing in the package may need anything outside it: it has no
 * dependencies.
 *
 *   npm run build && node scripts/check-package.mjs
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const cli = path.resolve(import.meta.dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(cli, 'package.json'), 'utf8'))
const run = (cmd, args, cwd, env = process.env) => execFileSync(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' })

if (pkg.dependencies && Object.keys(pkg.dependencies).length > 0) throw new Error('The client must have no dependencies')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-package-'))
try {
  const tarball = path.join(dir, run('npm', ['pack', '--silent', '--pack-destination', dir], cli).trim().split('\n').pop())
  const listed = run('tar', ['-tzf', tarball], dir).trim().split('\n')
  const stray = listed.filter(f => !/^package\/(dist\/[^/]+\.js|package\.json|README\.md|LICENSE)$/.test(f))
  if (stray.length) throw new Error(`The package holds files it should not: ${stray.join(', ')}`)

  const project = path.join(dir, 'project')
  fs.mkdirSync(project)
  fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'consumer', private: true }))
  run('npm', ['install', '--silent', '--no-audit', '--no-fund', '--offline', tarball], project)

  const bin = path.join(project, 'node_modules', '.bin', 'agenthix-cli')
  const env = { PATH: process.env.PATH, HOME: dir }
  const version = run(bin, ['--version'], project, env).trim()
  if (version !== pkg.version) throw new Error(`agenthix-cli --version said ${version}, not ${pkg.version}`)
  const help = run(bin, ['--help'], project, env)
  if (!/^agenthix-cli works inside hq as you/.test(help) || !/The agenthix command is another tool/.test(help)) {
    throw new Error('agenthix-cli --help does not open by naming the host command')
  }
  console.log(`${pkg.name}@${pkg.version}: installs, runs with plain Node, and its help names the host command`)
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
