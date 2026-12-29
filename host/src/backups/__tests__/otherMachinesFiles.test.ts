/** A backup of a Site of several machines holds its first machine's files: whoever exports or restores it is told whose are missing. */
import fs from 'node:fs'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { parseCommand } from '../../cli/commands'
import { runCommand, type Io } from '../../cli/run'
import { ownerHandler } from '../../owner/dispatch'
import { fakeSite, type FakeSite } from '../hourly/__tests__/site'

let site: FakeSite
let fresh: FakeMachine
beforeEach(() => {
  site = fakeSite()
  site.homes = { 'agenthix-2': ['p2', 'p3'], 'agenthix-3': ['p4'] }
  fs.mkdirSync(site.backups.onMachine('/mnt/away'), { recursive: true })
  fresh = fakeMachine()
})
afterEach(() => { site.cleanup(); fresh.cleanup() })

const run = async (m: FakeMachine, answers: string[], ...argv: string[]) => {
  let out = ''
  const io: Io = { out: t => { out += `${t}\n` }, write: t => { out += t }, err: t => { out += `${t}\n` }, ask: async () => answers.shift() ?? null }
  await runCommand(parseCommand(argv), (request, p) => ownerHandler(m.ctx)(request, p) as Promise<Record<string, unknown>>, io, '0.2.0')
  return out.replace(/\s+/g, ' ')
}

async function exported() {
  const said = await run(site, ['n', 'y'], 'backup', 'export', '--to', '/mnt/away')
  fs.cpSync(site.backups.onMachine('/mnt/away'), fresh.backups.onMachine('/mnt/away'), { recursive: true })
  return { said, key: /Key: (\S+)/.exec(said)![1]! }
}

it('names the projects of the other machines at the export, and again before a restore @SC-2678', async () => {
  const { said, key } = await exported()
  expect(said).toContain('The files of 3 projects are not in it, since another machine of the site keeps them: p2, p3, p4.')
  const [name] = fs.readdirSync(fresh.backups.onMachine('/mnt/away'))
  expect(await ownerHandler(fresh.ctx)({ op: 'restore.check', from: '/mnt/away', name, key }, () => {})).toMatchObject({ ok: true, result: { withoutFiles: ['p2', 'p3', 'p4'] } })
  expect(await run(fresh, ['1', key, 'n'], 'restore', '--from', '/mnt/away')).toContain('3 of its projects come back without their files, which are not in this backup: p2, p3, p4.')
})

it('says so when which projects those are could not be told @SC-2678', async () => {
  site.homesUnread = true
  const { said, key } = await exported()
  expect(said).toContain('If the site has other machines, the files of the projects they keep are not in it')
  expect(await run(fresh, ['1', key, 'n'], 'restore', '--from', '/mnt/away')).toContain('which projects those are could not be told when it was made')
})

it('says nothing of it where the Site has one machine @SC-2678', async () => {
  site.homes = {}
  const { said, key } = await exported()
  expect(said).not.toContain('not in it')
  expect(await run(fresh, ['1', key, 'n'], 'restore', '--from', '/mnt/away')).not.toContain('without')
})
