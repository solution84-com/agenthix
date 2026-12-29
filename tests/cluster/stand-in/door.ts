/**
 * The Site's door for its Computers (site/src/computers/door.ts), as it is, over one repository of its own; what hq
 * decides is decided here. `serve` and `ask <json>` as in site.ts.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import type { Duplex } from 'node:stream'
import path from 'node:path'
import { CLUSTER_PORTS, type ComputerWork, type ComputerWorkToolName } from '@agenthix/core'
import { carries } from '../../../site/src/computers/carries'
import { ComputersDoor } from '../../../site/src/computers/door'
import { errands } from '../../../site/src/computers/errands'
import { computerGit } from '../../../site/src/computers/git'
import { NotAllowed } from '../../../site/src/computers/hqAsk'
import { useComputer } from '../../../site/src/computers/tools'
import { getCodeDir } from '../../../site/src/server/storage/paths'
import { answers, askOne } from './socket'

const repository = getCodeDir({ ownerType: 'project', ownerId: 'p1', workspaceId: 'w1' })
const git = (...args: string[]) => execFileSync('git', ['-c', 'safe.directory=*', '-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], { cwd: repository }).toString().trim()
const secrets = new Map<string, string>()
const base64 = (text: string) => Buffer.from(text).toString('base64')
/** What the project lets the Computer `one` have. */
const DEVELOPMENT = {
  name: 'Development', variables: { REGION: 'eu-west-2' },
  secrets: [{ name: 'DATABASE_PASSWORD', base64: base64('made-up for a test'), file: false }, { name: 'DEPLOY_KEY', base64: base64('a made-up key\n'), file: true }],
}

const door = new ComputersDoor({
  ask: async (ask) => {
    if (ask.ask === 'enter' ? ask.ticket !== `ticket-${ask.computerId}` || secrets.has(ask.computerId) : secrets.get(ask.computerId) !== ask.secretHash) throw new NotAllowed('Not let in.', 403)
    if (ask.ask !== 'enter') return { projectId: 'p1', kept: [] }
    secrets.set(ask.computerId, ask.secretHash)
    return { projectId: 'p1', projectName: 'Storefront', environment: ask.computerId === 'one' ? DEVELOPMENT : null }
  },
  entered: async () => {},   // the real one writes it on the Computer's namespace, for an hq restored from a backup
  repositories: async () => [{ id: 'w1', name: 'Shop' }],
  git: computerGit,
  errands,
  carries,
})

/** One page of an app in a Computer, as the Site reads it for a person's browser. */
async function page(id: string, port: number): Promise<{ status?: number; body?: string; refused?: string }> {
  const socket: Duplex | null = await carries.connect(id, port).catch(() => null)
  if (!socket) return { refused: 'nothing answers' }
  return new Promise((resolve, reject) => {
    http.get({ createConnection: () => socket as never, headers: { host: `localhost:${port}` } }, (res) => {
      let body = ''
      res.on('data', d => { body += d }).on('end', () => resolve({ status: res.statusCode, body }))
    }).on('error', reject)
  })
}

if (process.argv[2] === 'ask') askOne(process.argv[3]!)
else {
  fs.rmSync(repository, { recursive: true, force: true })
  fs.mkdirSync(repository, { recursive: true })
  git('init', '-q', '-b', 'main')
  fs.writeFileSync(path.join(repository, 'README.md'), 'hello\n')
  git('add', '-A')
  git('commit', '-qm', 'First version')
  void door.listen(CLUSTER_PORTS.computers).then(() => answers<{ do: string; id: string; port: number; work: ComputerWork; tool: ComputerWorkToolName; args: Record<string, unknown> }>({
    save: ({ id }) => errands.save(id),
    use: ({ id, work, tool, args }) => useComputer(tool, args, { runId: work.name, sessionId: work.name }, {
      inUse: async () => ({ computerId: id, state: 'running', work }),
      ask: w => errands.ask(w.computerId, w.ask, w.args, w.withinMs, w.id),
      pause: async () => {},
    }).then(a => ({ text: a.content[0]!.text, refused: !!a.isError })),
    page: ({ id, port }) => page(id, port),
    branches: async () => ({ names: git('branch', '--format=%(refname:short) %(authorname)').split('\n') }),
  }))
}
