/**
 * `auth login`, `auth status` and `auth logout`: the client's own commands, not hq's tools. login reads a connection's
 * token from standard input, or asks for it without showing it (never from the command line), checks it with one call,
 * and saves it with hq's address in the person's configuration folder, readable only by them.
 */
import path from 'node:path'
import { UsageError } from './commands.js'
import { AUTH_USAGE } from './help.js'
import { HqClient } from './hqClient.js'
import { EXIT, type Io } from './io.js'
import { SetupError, TOKEN_ENV, configFile, connectionLabel, defaultTokenFile, hqAddressOf, mcpUrlOf, readTokenFrom } from './token.js'

type AuthOptions = { hq?: string; tokenFile?: string; help: boolean }

/** hq's address as people give it: the MCP endpoint without its `/mcp`. */
const shown = (url: URL) => `${url.origin}${url.pathname.replace(/\/mcp$/, '')}`

export async function runAuth(words: readonly string[], options: AuthOptions, io: Io, hold: (token: string) => void): Promise<number> {
  const plain = words.filter(w => w !== '--help' && w !== '-h')
  const help = options.help || plain.length < words.length
  const [verb, ...extra] = plain
  const known = verb === 'login' || verb === 'status' || verb === 'logout'
  if (help || !known) {
    io.out(['Usage:', ...AUTH_USAGE].join('\n'))
    return help && (!verb || known) ? EXIT.done : EXIT.usage
  }
  if (extra.length) throw new UsageError(`auth ${verb} takes no ${extra[0]}. See: agenthix-cli auth --help`)
  if (verb === 'login') return login(options, io, hold)
  if (verb === 'status') return status(options, io, hold)
  return logout(io)
}

async function login(options: AuthOptions, io: Io, hold: (token: string) => void): Promise<number> {
  if (options.tokenFile) throw new UsageError('auth login keeps the token in its own file: --token-file is for a token kept elsewhere.')
  const where = hqAddressOf(options.hq, io.env, io.files)
  if (!where) throw new UsageError('Which hq? agenthix-cli auth login --hq https://hq.example.com')
  const url = mcpUrlOf(where.address)
  const file = defaultTokenFile(io.env)
  const config = configFile(io.env)
  if (!file || !config) throw new SetupError('There is no configuration folder to save it in: set HOME or XDG_CONFIG_HOME.')
  if (!io.stdin) throw new UsageError('There is no standard input to read the token from.')
  const typed = io.stdin.isTTY
    ? await io.stdin.hidden(`A connection token for ${shown(url)} (make one in hq under Settings → Connections; it is not shown): `)
    : await io.stdin.read()
  const token = typed.trim()
  if (!token) throw new UsageError('No token was given. Nothing was saved.')
  if (/\s/.test(token)) throw new UsageError('That is more than one line or word: give one token. Nothing was saved.')
  hold(token)
  // Checked before anything is saved: a refused token, or an hq that doesn't answer, saves nothing.
  const tools = await new HqClient(url, token, io.fetch, io.version).tools()
  io.files.write(file, `${token}\n`)
  io.files.write(config, `${JSON.stringify({ hq: where.address }, null, 2)}\n`)
  io.out(`Signed in to ${shown(url)} with the connection ${connectionLabel(token)}, which offers ${tools.length} commands.`)
  io.out(`Saved in ${path.dirname(file)}, readable only by you.`)
  if (io.env[TOKEN_ENV]) io.err(`Note: ${TOKEN_ENV} is set, so it is used instead of the saved token until you unset it.`)
  return EXIT.done
}

async function status(options: AuthOptions, io: Io, hold: (token: string) => void): Promise<number> {
  const where = hqAddressOf(options.hq, io.env, io.files)
  if (!where) throw new SetupError('Not signed in to an hq. Run: agenthix-cli auth login --hq https://hq.example.com')
  const url = mcpUrlOf(where.address)
  const { token, from } = readTokenFrom(io.env, io.files, options.tokenFile)
  hold(token)
  io.out(`hq:         ${shown(url)} (from ${where.from})`)
  io.out(`connection: ${connectionLabel(token)}, as Settings → Connections lists it (token from ${from})`)
  // A refusal or no answer ends the run with its own exit code and words (3, 5).
  const client = new HqClient(url, token, io.fetch, io.version)
  const tools = await client.tools()
  io.out(`token:      works; the connection offers ${tools.length} commands`)
  const off = client.permissionsOff()
  if (off) io.out(`            ${off}`)
  return EXIT.done
}

function logout(io: Io): number {
  const file = defaultTokenFile(io.env)
  const config = configFile(io.env)
  const removed = [file, config].filter((f): f is string => f !== null && io.files.remove(f))
  io.out(removed.length
    ? `Signed out: the token and address saved in ${path.dirname(removed[0]!)} are removed. The connection itself works until it is revoked in hq, under Settings → Connections.`
    : 'Nothing is saved, so there is nothing to remove.')
  if (io.env[TOKEN_ENV]) io.err(`Note: ${TOKEN_ENV} is still set, and is still used.`)
  return EXIT.done
}
