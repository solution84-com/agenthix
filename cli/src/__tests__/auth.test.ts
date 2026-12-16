/** auth login, status and logout: the token saved with hq's address, owner-only, after one call has checked it. */
import { describe, it, expect } from 'vitest'
import { EXIT } from '../run.js'
import { HQ, TOKEN, cli, fakeHq, memoryFiles } from './fakeHq.js'

const HOME = { HOME: '/home/sam' }
const TOKEN_FILE = '/home/sam/.config/agenthix-cli/token'
const CONFIG = '/home/sam/.config/agenthix-cli/config.json'
const ok = () => ({ text: '[]' })

describe('auth login checks the token, then saves it with the address @SC-2499', () => {
  it('reads the token from standard input, checks it with a call, and saves both owner-only', async () => {
    const files = memoryFiles()
    const { hq, fetch } = fakeHq(ok)
    const { code, out } = await cli(['auth', 'login', '--hq', HQ], fetch, HOME, { files, stdin: { text: `${TOKEN}\n` } })
    expect(code).toBe(EXIT.done)
    expect(hq.auth.every(a => a === `Bearer ${TOKEN}`) && hq.auth.length > 0).toBe(true)
    expect(files.files.get(TOKEN_FILE)).toBe(`${TOKEN}\n`)
    expect(JSON.parse(files.files.get(CONFIG)!)).toEqual({ hq: HQ })
    expect(out).toContain('Signed in to https://hq.example.com with the connection ahx_conn_cnVuLX…')
  })

  it('asks for it without showing it when a person is at the terminal', async () => {
    const files = memoryFiles()
    const { code, prompts } = await cli(['auth', 'login', '--hq', HQ], fakeHq(ok).fetch, HOME, { files, stdin: { isTTY: true, typed: TOKEN } })
    expect(code).toBe(EXIT.done)
    expect(prompts[0]).toMatch(/connection token for https:\/\/hq\.example\.com.*not shown/)
    expect(files.files.get(TOKEN_FILE)).toBe(`${TOKEN}\n`)
  })

  it('saves nothing when hq refuses the token or does not answer', async () => {
    for (const [opts, exit] of [[{ status: 401 }, EXIT.refused], [{ down: true }, EXIT.unreachable]] as const) {
      const files = memoryFiles()
      const { code } = await cli(['auth', 'login', '--hq', HQ], fakeHq(ok, opts).fetch, HOME, { files, stdin: { text: TOKEN } })
      expect(code).toBe(exit)
      expect(files.files.size).toBe(0)
    }
  })

  it('takes no token on the command line, and refuses an empty one or no address', async () => {
    const files = memoryFiles()
    expect((await cli(['auth', 'login', '--hq', HQ, '--token', TOKEN], fakeHq(ok).fetch, HOME, { files, stdin: { text: '' } })).code).toBe(EXIT.usage)
    expect((await cli(['auth', 'login', '--hq', HQ], fakeHq(ok).fetch, HOME, { files, stdin: { text: '\n' } })).code).toBe(EXIT.usage)
    expect((await cli(['auth', 'login'], fakeHq(ok).fetch, HOME, { files, stdin: { text: TOKEN } })).err).toMatch(/Which hq\?/)
    expect(files.files.size).toBe(0)
  })

  it('keeps them under XDG_CONFIG_HOME when it is set', async () => {
    const files = memoryFiles()
    await cli(['auth', 'login', '--hq', HQ], fakeHq(ok).fetch, { ...HOME, XDG_CONFIG_HOME: '/cfg' }, { files, stdin: { text: TOKEN } })
    expect([...files.files.keys()].sort()).toEqual(['/cfg/agenthix-cli/config.json', '/cfg/agenthix-cli/token'])
  })
})

describe('once signed in, commands use the saved hq and token @SC-2499', () => {
  it('needs neither --hq nor AGENTHIX_TOKEN', async () => {
    const files = memoryFiles({ [TOKEN_FILE]: `${TOKEN}\n`, [CONFIG]: JSON.stringify({ hq: HQ }) })
    const { hq, fetch } = fakeHq(() => ({ text: '[]' }))
    expect((await cli(['tasks', 'list', 'SHOP'], fetch, HOME, { files })).code).toBe(EXIT.done)
    expect(hq.calls).toEqual([{ name: 'list_tasks', args: { projectId: 'SHOP' } }])
  })
})

describe('auth status says which hq and connection, and whether the token works @SC-2499', () => {
  const files = () => memoryFiles({ [TOKEN_FILE]: `${TOKEN}\n`, [CONFIG]: JSON.stringify({ hq: HQ }) })

  it('names the address, the connection as Settings → Connections lists it, and that it works', async () => {
    const { code, out } = await cli(['auth', 'status'], fakeHq(ok).fetch, HOME, { files: files() })
    expect(code).toBe(EXIT.done)
    expect(out).toContain('hq:         https://hq.example.com (from saved by auth login)')
    expect(out).toContain(`connection: ahx_conn_cnVuLX…, as Settings → Connections lists it (token from ${TOKEN_FILE})`)
    expect(out).toMatch(/token: +works/)
  })

  it('says a refused token is refused, exit 3, and an hq not answering, exit 5', async () => {
    const refused = await cli(['auth', 'status'], fakeHq(ok, { status: 401 }).fetch, HOME, { files: files() })
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toMatch(/unknown, expired or revoked/)
    expect((await cli(['auth', 'status'], fakeHq(ok, { down: true }).fetch, HOME, { files: files() })).code).toBe(EXIT.unreachable)
  })

  it('says how to sign in when nothing is saved, exit 2', async () => {
    const { code, err } = await cli(['auth', 'status'], fakeHq(ok).fetch, HOME, { files: memoryFiles() })
    expect(code).toBe(EXIT.usage)
    expect(err).toMatch(/auth login --hq/)
  })
})

describe('auth logout removes what login saved @SC-2499', () => {
  it('removes the token and the address, and says the connection itself still works until revoked', async () => {
    const files = memoryFiles({ [TOKEN_FILE]: `${TOKEN}\n`, [CONFIG]: JSON.stringify({ hq: HQ }) })
    const { code, out } = await cli(['auth', 'logout'], fakeHq(ok).fetch, HOME, { files })
    expect(code).toBe(EXIT.done)
    expect(files.files.size).toBe(0)
    expect(out).toMatch(/revoked in hq, under Settings → Connections/)
    expect((await cli(['auth', 'logout'], fakeHq(ok).fetch, HOME, { files })).out).toMatch(/Nothing is saved/)
  })

  it('auth alone, or an unknown verb, shows its usage', async () => {
    expect((await cli(['auth'], fakeHq(ok).fetch, HOME)).code).toBe(EXIT.usage)
    expect((await cli(['auth', '--help'], fakeHq(ok).fetch, HOME)).code).toBe(EXIT.done)
    expect((await cli(['auth', 'fly'], fakeHq(ok).fetch, HOME)).out).toMatch(/auth login/)
  })
})
