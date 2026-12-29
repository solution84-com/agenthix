/** The Computer's own program (computer/system), run here in a home folder of its own, asked through the Site's door. */
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { dirs } = vi.hoisted(() => ({ dirs: { root: '', ws: '' } }))
vi.mock('#db', () => ({ prisma: {} }))
vi.mock('../../agents/agentDiskPaths', async original => ({ ...await original<object>(), getSiteRoot: () => dirs.root }))
vi.mock('../../server/storage/paths', async original => ({ ...await original<object>(), getCodeDir: () => dirs.ws }))
vi.mock('../../server/homes/homes', async original => ({ ...await original<object>(), awayHomeOf: () => null }))

import { gitOn, makeOwner, sh, type Owner } from '../../server/branches/__tests__/gitFixture'
import { Carries } from '../carries'
import { ComputersDoor } from '../door'
import { Errands } from '../errands'
import { computerGit } from '../git'

const SECRET = 'made-by-itself-and-long'
const PROGRAM = path.resolve(import.meta.dirname, '../../../../computer/system/usr/local/lib/agenthix/computer-work.mjs')
const of = (name: string, from: Record<string, string> = {}) => ({ name, branch: `computer/${name}`, from, author: { name: 'Ada', email: 'ada@agents.hq.invalid' } })

let owner: Owner
let door: ComputersDoor
let home: string
let program: ChildProcess
let errands: Errands
const starts = () => { program = spawn(process.execPath, [PROGRAM], { env: { PATH: process.env.PATH, HOME: home, GIT_CONFIG_NOSYSTEM: '1' }, stdio: 'ignore' }) }

type Said = { refused?: string; text?: string; output?: string; running?: boolean; exit?: unknown; command?: string; note?: string }
const ask = (what: string, args: object = {}, work = of('shop-1')) => errands.ask('c1', what, { ...args, work }, 20_000) as Promise<Said>
const runs = async (command: string, work = of('shop-1')) => (await ask('run', { command }, work)).output!.trim()

beforeEach(async () => {
  owner = makeOwner()
  await gitOn(owner)
  Object.assign(dirs, { root: owner.root, ws: owner.ws })
  errands = new Errands(300)
  door = new ComputersDoor({
    ask: async a => (a.ask === 'enter' ? { projectId: 'p1', projectName: 'Shop', environment: null } : { projectId: 'p1', kept: [] }),
    entered: () => Promise.resolve(),
    repositories: async () => [{ id: 'w1', name: 'shop' }], git: computerGit, errands, carries: new Carries(errands),
  })
  const url = `http://127.0.0.1:${await door.listen(0, '127.0.0.1')}`
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'computer-home-')))
  fs.writeFileSync(path.join(home, '.agenthix.json'), JSON.stringify({ site: url, computerId: 'c1', secret: SECRET }))
  sh(owner.ws, ['branch', 'half-done'])
  fs.mkdirSync(path.join(home, 'shop'))
  await new Promise<void>((resolve, reject) => spawn('git', ['clone', '-q', '-o', 'agenthix', `${url.replace('//', `//c1:${SECRET}@`)}/git/w1`, path.join(home, 'shop')], { stdio: 'ignore' })
    .on('exit', code => (code ? reject(new Error(`clone: ${code}`)) : resolve())))
  starts()
})
afterEach(() => {
  program.kill('SIGKILL')
  door.stop()
  fs.rmSync(owner.root, { recursive: true, force: true })
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
})

describe("an agent's work in a Computer @SC-2641", () => {
  it('is in a folder and on a branch of its own, beside another\'s', async () => {
    expect(await runs('pwd && git branch --show-current')).toBe(`${home}/work/shop-1/shop\ncomputer/shop-1`)
    await ask('write', { path: 'mine.txt', content: 'one\n' })
    expect(await runs('ls', of('shop-2'))).toBe('README.md')
    expect(await runs('git branch --show-current', of('shop-2'))).toBe('computer/shop-2')
    expect((await ask('read', { path: 'mine.txt' })).text).toBe('1\tone\n2\t')
  })

  it('goes on from what an earlier Computer pushed, and before that from the branch the work has', async () => {
    sh(owner.ws, ['branch', 'computer/shop-1', 'half-done'])
    fs.writeFileSync(path.join(owner.ws, 'late.txt'), 'x')
    const main = sh(owner.ws, ['rev-parse', 'half-done']).trim()
    expect(await runs('git rev-parse HEAD')).toBe(main)
    expect(await runs('git rev-parse HEAD && git branch --show-current', of('shop-2', { w1: 'half-done' }))).toBe(`${main}\ncomputer/shop-2`)
  })

  it('commits as the agent, and its push arrives', async () => {
    await ask('write', { path: 'a.txt', content: 'a\n' })
    const { output, exit } = await ask('run', { command: 'git add -A && git commit -qm "add a" && git push -q agenthix HEAD' })
    expect([exit, output]).toEqual([0, ''])
    expect(sh(owner.ws, ['log', '-1', '--format=%an <%ae>', 'computer/shop-1']).trim()).toBe('Ada <ada@agents.hq.invalid>')
  })

  it('edits only what matches once, unless told all', async () => {
    await ask('write', { path: 'a.txt', content: 'x y x' })
    expect((await ask('edit', { path: 'a.txt', old: 'x', new: 'z' })).refused).toContain('2 times')
    expect((await ask('edit', { path: 'a.txt', old: 'q', new: 'z' })).refused).toContain('not in')
    await ask('edit', { path: 'a.txt', old: 'x', new: '$&', all: true })
    expect(fs.readFileSync(path.join(home, 'work/shop-1/shop/a.txt'), 'utf8')).toBe('$& y $&')
  })

  it("never answers with the Computer's own secret @SC-2640", async () => {
    const said = await runs('git remote get-url agenthix; cat ~/.agenthix.json; printf %s "c1:$(node -p \'JSON.parse(require("fs").readFileSync(process.env.HOME+"/.agenthix.json")).secret\')" | base64')
    expect(said).not.toContain(SECRET)
    expect(said).not.toContain(Buffer.from(`c1:${SECRET}`).toString('base64'))
    expect(said).toContain("this Computer's own secret")
  })

  it('goes on past the wait, is asked about and stopped by its id, and is listed for its own work only', async () => {
    const { running, command } = await ask('run', { command: 'echo up; sleep 60', waitSeconds: 0.5 })
    expect(running).toBe(true)
    expect((await ask('command', {})).text).toContain(`${command}: running`)
    expect((await ask('command', {}, of('shop-2'))).text).toContain('no command')
    expect(await ask('command', { id: command, stop: true })).toMatchObject({ running: false, exit: 'SIGTERM' })
  })

  it('goes on while the program starts again, and is asked about after', async () => {
    const { command } = await ask('run', { command: 'sleep 2; echo done > finished.txt; echo all of it', waitSeconds: 0.2 })
    program.kill('SIGKILL')
    starts()
    expect(await ask('command', { id: command })).toMatchObject({ running: false, output: expect.stringContaining('all of it') })
    expect(fs.existsSync(path.join(home, 'work/shop-1/shop/finished.txt'))).toBe(true)
  })

  it('says so where the project was not cloned', async () => {
    fs.rmSync(path.join(home, 'shop'), { recursive: true })
    expect(await ask('run', { command: 'pwd' })).toMatchObject({ output: `${home}/work/shop-1\n`, note: expect.stringContaining('No repository') })
  })
})

describe('the environment its project lets it have @SC-2645', () => {
  const base64 = (value: string | Buffer) => Buffer.from(value).toString('base64')

  it('is in every command, but never in place of what the system itself needs', async () => {
    program.kill('SIGKILL')
    const { furnish } = await import(path.join(path.dirname(PROGRAM), 'furnish.mjs')) as { furnish: (environment: object, worker: object) => void }
    vi.spyOn(console, 'log').mockImplementation(() => {})
    furnish({
      name: 'Development', variables: { REGION: 'eu-west-2', PATH: '/nowhere' },
      secrets: [
        { name: 'DATABASE_URL', base64: base64('postgres://a:b$c "d"\ne'), file: false }, { name: 'KEY_FILE', base64: base64('-----KEY-----\n'), file: true },
        { name: 'BYTES', base64: base64(Buffer.from([1, 0, 2])), file: false }, { name: 'HOME', base64: base64('/elsewhere'), file: false },
      ],
    }, { home, uid: process.getuid!(), gid: process.getgid!() })
    starts()
    expect(await runs('printf "%s|%s" "$REGION" "$DATABASE_URL"')).toBe('eu-west-2|postgres://a:b$c "d"\ne')
    expect(await runs('cat "$KEY_FILE"')).toBe('-----KEY-----')
    expect(await runs('wc -c < "$BYTES"')).toBe('3')
    expect(await runs('echo "$HOME"; git --version > /dev/null && echo found')).toBe(`${home}\nfound`)
    for (const file of ['environment.json', 'secrets/KEY_FILE']) expect(fs.statSync(path.join(home, '.agenthix', file)).mode & 0o777).toBe(0o600)
  })

  it('is none, and nothing is missed, where the project lets it have none', async () => {
    expect(await runs('echo "[$REGION]"')).toBe('[]')
  })
})
