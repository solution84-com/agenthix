import { describe, it, expect } from 'vitest'
import { SetupError, defaultTokenFile, mcpUrlOf, readToken, type FileAccess } from '../token.js'

const TOKEN = 'ahx_conn_dG9rZW4tcmVhZC1mcm9tLWEtZmlsZS1vci1lbnY'

function files(entries: Record<string, { text: string; mode: number; uid?: number }>, uid: number | null = 501): FileAccess {
  return {
    read: f => entries[f]?.text ?? null,
    mode: f => (entries[f] ? { mode: entries[f]!.mode, uid: entries[f]!.uid ?? 501 } : null),
    uid: () => uid,
    write: () => { throw new Error('not written here') },
    remove: () => false,
  }
}

describe('the token is read from the environment or a file only its owner may read @SC-2494', () => {
  it('reads AGENTHIX_TOKEN', () => {
    expect(readToken({ AGENTHIX_TOKEN: TOKEN }, files({}), undefined)).toBe(TOKEN)
  })

  it('reads the default file in the person\'s configuration folder, when it is theirs alone', () => {
    const file = defaultTokenFile({ HOME: '/home/sam' })!
    expect(file).toBe('/home/sam/.config/agenthix-cli/token')
    expect(readToken({ HOME: '/home/sam' }, files({ [file]: { text: `${TOKEN}\n`, mode: 0o100600 } }), undefined)).toBe(TOKEN)
  })

  it('a named token file wins over the environment', () => {
    expect(readToken({ AGENTHIX_TOKEN: 'other' }, files({ '/t': { text: TOKEN, mode: 0o100400 } }), '/t')).toBe(TOKEN)
  })

  it('refuses a file other people can read, or another user\'s, and never shows the token', () => {
    for (const [mode, uid] of [[0o100644, 501], [0o100640, 501], [0o100600, 0]] as const) {
      let error: unknown
      try {
        readToken({}, files({ '/t': { text: TOKEN, mode, uid } }), '/t')
      } catch (e) {
        error = e
      }
      expect(error).toBeInstanceOf(SetupError)
      expect((error as Error).message).not.toContain(TOKEN)
    }
  })

  it('says where to put one when there is none', () => {
    expect(() => readToken({ HOME: '/home/sam' }, files({}), undefined)).toThrow(/AGENTHIX_TOKEN.*Settings → Connections/)
  })
})

describe('hq is reached over HTTPS, at the endpoint MCP uses @SC-2493', () => {
  it('adds /mcp once, and keeps a path hq is served under', () => {
    expect(mcpUrlOf('https://hq.example.com').href).toBe('https://hq.example.com/mcp')
    expect(mcpUrlOf('https://hq.example.com/mcp').href).toBe('https://hq.example.com/mcp')
    expect(mcpUrlOf('https://example.com/hq/').href).toBe('https://example.com/hq/mcp')
  })

  it('refuses plain http but on this computer, and an address carrying a name or password', () => {
    expect(() => mcpUrlOf('http://hq.example.com')).toThrow(SetupError)
    expect(mcpUrlOf('http://localhost:4101').href).toBe('http://localhost:4101/mcp')
    expect(() => mcpUrlOf('https://me:secret@hq.example.com')).toThrow(SetupError)
    expect(() => mcpUrlOf(undefined)).toThrow(/AGENTHIX_HQ_URL/)
  })
})
