/**
 * The files server of a Site of several machines (ADR-0242): the host service's image, started by its fourth entry
 * point as a pod on each machine. The kernel serves the folders, in the pod's own network, so a file server the
 * machine already runs is left alone. Only NFS 4.2, which needs the one port.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { SERVED_MACHINES, SERVED_WHOLE } from '@agenthix/core'
import { SERVED } from './exports'
import { FilesServer, type Run } from './server'

const ROOT = process.env.SITE_ROOT ?? ''
const CLIENTS = (process.env.FILES_CLIENTS ?? '').split(',').filter(Boolean)
/** The Site's first machine, on every other. */
const WHOLE = process.env.FILES_WHOLE || undefined
const MACHINES = process.env.FILES_MACHINES ?? ''
const LOOK_MS = 250
const NFSD = '/proc/fs/nfsd'
/** The kernel's least. After a start, a first write waits this long for machines that had files open. */
const WAIT_SECONDS = '10'

const run: Run = (command, args) => new Promise(resolve => {
  const child = spawn(command, args, { stdio: ['ignore', 'inherit', 'pipe'] })
  let stderr = ''
  child.stderr.on('data', (d: Buffer) => { if (stderr.length < 8192) stderr += d.toString('utf8') })
  child.on('error', err => resolve({ code: 127, stderr: err.message }))
  child.on('close', code => resolve({ code: code ?? 1, stderr }))
})

async function ok(command: string, ...args: string[]): Promise<void> {
  const r = await run(command, args)
  if (r.code !== 0) throw new Error(`${command} ${args.join(' ')}: ${r.stderr.trim()}`)
}

async function main(): Promise<void> {
  if (!ROOT.startsWith('/')) throw new Error("SITE_ROOT is not the Site's folder.")
  fs.mkdirSync(SERVED, { recursive: true })
  await ok('mount', '-t', 'tmpfs', '-o', 'size=1m,mode=755', 'served', SERVED)
  fs.writeFileSync(`${SERVED}/${SERVED_MACHINES}`, MACHINES)
  if (WHOLE) {
    fs.mkdirSync(`${SERVED}/${SERVED_WHOLE}`, { mode: 0o700 })
    await ok('mount', '--bind', ROOT, `${SERVED}/${SERVED_WHOLE}`)
  }
  fs.mkdirSync('/var/lib/nfs/v4recovery', { recursive: true })
  if (!fs.existsSync(`${NFSD}/threads`)) await ok('mount', '-t', 'nfsd', 'nfsd', NFSD)
  // Linux lends a file to the machine that writes it, and until it is back a program here that doesn't wait can't open
  // it: `grep -r` and `tar` leave such a file out. For the whole machine, until it starts again.
  fs.writeFileSync('/proc/sys/fs/leases-enable', '0')
  fs.writeFileSync(`${NFSD}/nfsv4leasetime`, WAIT_SECONDS)
  fs.writeFileSync(`${NFSD}/nfsv4gracetime`, WAIT_SECONDS)
  const server = new FilesServer({ root: ROOT, clients: CLIENTS, whole: WHOLE, exportsFile: '/etc/exports', run, log: console.warn })
  await server.look()
  const mountd = spawn('rpc.mountd', ['--foreground', '-N', '2', '-N', '3'], { stdio: 'inherit' })
  // Nothing new is served without it, so the pod starts again.
  mountd.on('error', () => process.exit(1)).on('exit', () => process.exit(1))
  await ok('rpc.nfsd', '-N', '3', '8')
  console.log(`Serving to ${CLIENTS.length} other ${CLIENTS.length === 1 ? 'machine' : 'machines'}`)
  process.on('SIGTERM', () => { void run('rpc.nfsd', ['0']).finally(() => process.exit(0)) })
  for (;;) {
    await server.look().catch((err: unknown) => console.error(err instanceof Error ? err.message : err))
    await new Promise(r => setTimeout(r, LOOK_MS))
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
