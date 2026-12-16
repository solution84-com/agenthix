/**
 * Where the client finds hq and its token. The token never goes on the command line, where other
 * people on the machine and the shell's history can read it: it comes from AGENTHIX_TOKEN, or from a file only its
 * owner may read — AGENTHIX_TOKEN_FILE, `--token-file`, or the default in the person's own configuration folder.
 * Nothing here ever prints it.
 */
import path from 'node:path'

export type Env = Readonly<Record<string, string | undefined>>

export type FileAccess = {
  /** The file's text, or null when there is none. */
  read(file: string): string | null
  /** The file's permission bits and owner, or null on a system with none (Windows). */
  mode(file: string): { mode: number; uid: number } | null
  /** The user this process runs as, or null on a system with none. */
  uid(): number | null
  /** Writes the file whole, readable only by its owner, in a folder only its owner can open; replaces one there. */
  write(file: string, text: string): void
  /** Removes the file; false when there was none. */
  remove(file: string): boolean
}

export class SetupError extends Error {}

export const TOKEN_ENV = 'AGENTHIX_TOKEN'
export const TOKEN_FILE_ENV = 'AGENTHIX_TOKEN_FILE'
export const HQ_ENV = 'AGENTHIX_HQ_URL'
const CONNECTION_PREFIX = 'ahx_conn_'

export function defaultTokenFile(env: Env): string | null {
  const config = env.XDG_CONFIG_HOME || (env.HOME ? path.join(env.HOME, '.config') : env.APPDATA)
  return config ? path.join(config, 'agenthix-cli', 'token') : null
}

/** The file `auth login` keeps hq's address in, beside the token. */
export function configFile(env: Env): string | null {
  const token = defaultTokenFile(env)
  return token ? path.join(path.dirname(token), 'config.json') : null
}

/** The address `auth login` saved, if any. */
export function savedHq(env: Env, files: FileAccess): string | undefined {
  const file = configFile(env)
  const text = file ? files.read(file) : null
  if (!text) return undefined
  try {
    const hq = (JSON.parse(text) as { hq?: unknown }).hq
    return typeof hq === 'string' && hq ? hq : undefined
  } catch {
    return undefined
  }
}

/** hq's address and where it came from: `--hq`, then the environment, then what `auth login` saved. */
export function hqAddressOf(given: string | undefined, env: Env, files: FileAccess): { address: string; from: string } | null {
  if (given) return { address: given, from: '--hq' }
  if (env[HQ_ENV]) return { address: env[HQ_ENV], from: HQ_ENV }
  const saved = savedHq(env, files)
  return saved ? { address: saved, from: 'saved by auth login' } : null
}

export function readToken(env: Env, files: FileAccess, tokenFile: string | undefined): string {
  return readTokenFrom(env, files, tokenFile).token
}

/** The token, and where it was read from: the environment's name or the file's path. */
export function readTokenFrom(env: Env, files: FileAccess, tokenFile: string | undefined): { token: string; from: string } {
  const fromEnv = env[TOKEN_ENV]?.trim()
  if (fromEnv && !tokenFile) return { token: fromEnv, from: TOKEN_ENV }
  const file = tokenFile ?? env[TOKEN_FILE_ENV] ?? defaultTokenFile(env)
  const text = file ? files.read(file) : null
  if (!file || text === null) {
    throw new SetupError(
      `No connection token. Run agenthix-cli auth login --hq <address>, set ${TOKEN_ENV}, or save the token in ` +
        `${file ?? 'a file'} readable only by you (chmod 600). Make one in hq under Settings → Connections.`,
    )
  }
  const owner = files.mode(file)
  const me = files.uid()
  if (owner && (owner.mode & 0o077) !== 0) {
    throw new SetupError(`${file} can be read by other people on this computer. Make it yours alone: chmod 600 ${file}`)
  }
  if (owner && me !== null && owner.uid !== me) throw new SetupError(`${file} belongs to another user; use a token file of your own.`)
  const token = text.trim()
  if (!token) throw new SetupError(`${file} is empty.`)
  return { token, from: file }
}

/**
 * How Settings → Connections lists the connection a token is for: its first characters, never enough to use. Anything
 * else is not a connection token, and none of it is shown.
 */
export function connectionLabel(token: string): string {
  return token.startsWith(CONNECTION_PREFIX) ? `${token.slice(0, CONNECTION_PREFIX.length + 6)}…` : 'a token that is not a connection token'
}

/** hq's MCP address from what the person gave: https, or http on this computer only. */
export function mcpUrlOf(given: string | undefined): URL {
  if (!given) throw new SetupError(`Which hq? Run agenthix-cli auth login --hq https://hq.example.com, set ${HQ_ENV} to its address, or pass --hq`)
  let url: URL
  try {
    url = new URL(given)
  } catch {
    throw new SetupError(`${given} is not an address like https://hq.example.com`)
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new SetupError('hq is reached over HTTPS, so the token is never sent in the clear (http only on this computer).')
  }
  if (url.username || url.password) throw new SetupError('Put no name or password in the address; the token is read on its own.')
  url.pathname = `${url.pathname.replace(/\/+$/, '').replace(/\/mcp$/, '')}/mcp`
  url.search = ''
  url.hash = ''
  return url
}
