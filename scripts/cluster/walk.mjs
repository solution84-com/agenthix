// The install test's browser walk (hq/e2e/install) against hq on a test machine: the first account, setup, and a
// message an agent answers, on a stand-in model. The machine is on a network of its own, so the browser reaches it
// through an SSH tunnel, and it reaches the stand-in, which runs here, by the name Lima gives this computer.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

const ROOT = path.join(import.meta.dirname, '../..')

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer().on('error', reject).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) })
})

async function answers(port) {
  for (let i = 0; i < 50; i++) {
    const open = await new Promise(r => { const s = net.connect(port, '127.0.0.1', () => { s.destroy(); r(true) }).on('error', () => r(false)) })
    if (open) return
    await new Promise(r => setTimeout(r, 200))
  }
  throw new Error(`Nothing answers on ${port}`)
}

/** The same for every walk, since hq keeps the address it was given in the first. INSTALL_TEST_MODEL_PORT chooses it, for machines that are let through to one port here. */
let modelPort

/** @param {{ machine: string, hq: string, link: string, console: string, model: string }} at `model`: this computer's address there. */
export const walk = at => browse({
  machine: at.machine, spec: 'walkthrough', model: at.model,
  env: { INSTALL_TEST_HQ: at.hq, INSTALL_TEST_LINK: at.link, INSTALL_TEST_CONSOLE: at.console, INSTALL_TEST_HQ_SERVER: 'agenthix-hq-server', INSTALL_TEST_AGENT_RUN: '1' },
})

/**
 * Runs one of hq/e2e/install's files in a browser that reaches the machine's own addresses.
 * @param {{ machine: string, spec: string, env: Record<string, string>, model?: string, second?: string }} ask
 */
export async function browse({ machine, spec, env, model: modelAt, second }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cluster-walk-'))
  const config = path.join(process.env.LIMA_HOME || path.join(os.homedir(), '.lima'), machine, 'ssh.config')
  const ssh = ['-F', config, '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'BatchMode=yes']
  const [proxy, model] = [await freePort(), modelPort ??= Number(process.env.INSTALL_TEST_MODEL_PORT) || await freePort()]
  const children = [
    spawn('ssh', [...ssh, '-N', '-D', `127.0.0.1:${proxy}`, `lima-${machine}`], { stdio: 'inherit' }),
    spawn('node', [path.join(ROOT, 'scripts/install-test/stand-in-model.mjs'), String(model), path.join(dir, 'model.log')], { stdio: 'ignore' }),
  ]
  // The walk runs a command in hq's container with `docker`: that machine's, not this one's.
  const bin = path.join(dir, 'bin')
  fs.mkdirSync(bin)
  fs.writeFileSync(path.join(bin, 'docker'), `#!/bin/sh\nexec ssh ${ssh.map(a => `'${a}'`).join(' ')} 'lima-${machine}' sudo docker "$@"\n`, { mode: 0o755 })
  if (second) {
    const there = ['-F', path.join(path.dirname(path.dirname(config)), second, 'ssh.config'), ...ssh.slice(2)]
    fs.writeFileSync(path.join(bin, 'agenthix-there'), `#!/bin/sh\nexec ssh ${there.map(a => `'${a}'`).join(' ')} 'lima-${second}' sudo docker exec agenthix-host agenthix "$@"\n`, { mode: 0o755 })
  }
  try {
    await answers(proxy)
    await answers(model)
    execFileSync('npx', ['playwright', 'test', spec, '--project', 'install', '--workers', '1', '--trace', 'off', '--output', path.join(dir, 'results')], {
      cwd: path.join(ROOT, 'hq'), stdio: 'inherit',
      env: {
        ...process.env, PATH: `${bin}:${process.env.PATH}`, INSTALL_TEST_PROXY: `socks5://127.0.0.1:${proxy}`, ...env,
        ...(modelAt ? { INSTALL_TEST_MODEL: `http://${modelAt}:${model}/v1` } : {}),
        ...(second ? { INSTALL_TEST_SECOND: path.join(bin, 'agenthix-there') } : {}),
      },
    })
  } finally {
    for (const c of children) c.kill()
  }
  fs.rmSync(dir, { recursive: true, force: true })
}
