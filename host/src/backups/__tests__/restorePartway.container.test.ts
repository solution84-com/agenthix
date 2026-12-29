/**
 * A real restore whose host service is killed in the middle, against a real Docker (`npm run test:container` with
 * HOST_E2E=1). Over what ran here, the host service goes back by itself to the backup it took first. On a machine that ran
 * nothing, what is left is not an installation, and the way on that `status` names brings everything back. Its images, ports, namespace and guard are those of `restoreHqInPlace.container.test.ts`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { freePorts, testNamespace } from '../../__tests__/containerGuard'
import { IMAGE, Machine, pause } from './inPlace'

const [HQ_PORT, CONSOLE_PORT] = await freePorts(2)
const ADDRESS = `http://localhost:${HQ_PORT}`
/** Enough of HQ's storage for its restore to take seconds, so the kill lands inside it. */
const STORAGE_MB = 600

const SEND = `const c=require('net').createConnection('/run/host/owner.sock');c.on('connect',()=>c.write(process.env.REQUEST+'\\n'));c.resume()`

describe.skipIf(!process.env.HOST_E2E)('a restore cut short by the end of the host service @SC-2632', () => {
  let m: Machine
  const row = (service: 'hq-db' | 'site-db') => m.psql(service, 'select body from p13_probe')
  const say = (body: string) => { for (const db of ['hq-db', 'site-db'] as const) m.psql(db, `update p13_probe set body = '${body}'`) }
  const status = () => m.cli('', 'status').text.replace(/\s+/g, ' ')

  /** Sends the restore and kills the host service once it writes into HQ's data, then starts it again. */
  async function cutShort(request: object, record: string, begun: RegExp): Promise<void> {
    m.docker('exec', '-d', '-e', `REQUEST=${JSON.stringify(request)}`, m.names.hostContainer, 'node', '-e', SEND)
    for (let i = 0; ; i++) {
      if (i > 1200) throw new Error('the restore never began')
      try {
        if (!begun.test(m.docker('exec', m.names.hostContainer, 'cat', `/state/${record}`))) throw new Error('not yet')
        m.psql('hq-db', 'select 1')
        // Past the stop: its database is up again, or made, for its data.
        if (!m.running(m.names.container('hq-server'))) break
        await pause(100)
      } catch {
        await pause(100)
      }
    }
    m.docker('kill', m.names.hostContainer)
    expect(m.file(record)).not.toBeNull()
    m.docker('start', m.names.hostContainer)
    for (let i = 0; i < 100 && !status().includes('host service'); i++) await pause(200)
  }

  const refusesToPassForOne = (command: string) => {
    expect(status()).toContain('Restore not finished')
    expect(status()).toContain(command)
    expect(status()).not.toContain('agenthix install')
    const install = m.cli('', 'install', '--address', ADDRESS, '--console-port', String(CONSOLE_PORT), '--yes')
    expect(install.code).not.toBe(0)
    expect(install.text.replace(/\s+/g, ' ')).toContain('stopped partway')
    expect(m.running(m.names.container('hq-server'))).toBe(false)
    expect(m.running(m.names.siteContainer)).toBe(false)
  }

  beforeAll(async () => {
    m = new Machine(testNamespace('hqpw'), 'p13-hq')
    await m.start()
    const installed = m.cli('', 'install', '--address', ADDRESS, '--console-port', String(CONSOLE_PORT), '--yes')
    expect(installed.code, installed.text).toBe(0)
    await m.siteReady()
    for (const db of ['hq-db', 'site-db'] as const) m.psql(db, "create table p13_probe (body text); insert into p13_probe values ('night A')")
    m.docker('run', '--rm', '-v', `${m.names.hqStorageVolume}:/v`, '--entrypoint', 'sh', IMAGE, '-c', `dd if=/dev/urandom of=/v/p13-large bs=1M count=${STORAGE_MB} 2>/dev/null`)
  }, 20 * 60_000)

  afterAll(() => m?.cleanUp(), 5 * 60_000)

  it('over what runs here: the host service goes back to how it was as it starts, and nobody has to do anything', async () => {
    const nightA = m.takeBackup()
    say('Tuesday')
    await cutShort({ op: 'backup.restore', target: 'hq', source: { from: 'machine', backupId: nightA } }, 'lock.json', /"stage": ?"changing"/)
    expect(status()).toContain('locked since')
    const page = await fetch(ADDRESS, { headers: { accept: 'text/html' } }).catch(() => null)
    expect(page ? [page.status, await page.text()] : null).toEqual([503, expect.stringContaining('HQ')])
    for (let i = 0; i < 600 && m.file('lock.json') !== null; i++) await pause(1000)
    expect(m.file('lock.json')).toBeNull()
    expect([row('hq-db'), row('site-db')]).toEqual(['Tuesday', 'Tuesday'])
    await m.siteReady()
    expect((await fetch(ADDRESS)).status).toBe(200)
  }, 20 * 60_000)

  it('onto a machine that ran nothing: the same restore again clears what is left and brings it all back', async () => {
    const { file, key } = m.must({ op: 'backup.exportNow' }) as { file: string; key: string }
    // The machine as if HQ had never run on it; the export stays, as if it had been copied there.
    for (const p of [m.names.siteProject, m.names.consoleProject, m.names.hqProject]) m.docker('compose', '-p', p, 'down', '-v')
    m.onState('rm -rf /s/hq /s/site /s/console /s/secrets.json /s/link')
    const name = file.split('/').pop()!
    const run = { op: 'restore.run', from: file, name, key, hqPort: HQ_PORT, consolePort: CONSOLE_PORT }
    await cutShort(run, 'restore/partway.json', /./)
    refusesToPassForOne('agenthix restore --from')
    expect(m.ask(run)).toMatchObject({ ok: true, result: { hqAddress: ADDRESS } })
    expect([row('hq-db'), row('site-db')]).toEqual(['Tuesday', 'Tuesday'])
    await m.siteReady()
    expect(m.file('restore/partway.json')).toBeNull()
    expect(status()).not.toContain('Restore not finished')
  }, 20 * 60_000)
})
