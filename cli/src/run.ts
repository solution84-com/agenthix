/**
 * One run of `agenthix-cli`: the options, the commands from the hq it talks to, the call, and what is printed. Every
 * effect comes in through `Io`, so the tests drive it whole.
 */
import { runAuth } from './auth.js'
import { argumentsOf, checkNeeded, commandName, commandsOf, findCommand, hasFlag, UsageError, type Command } from './commands.js'
import { INTRO, USAGE, commandHelp, deprecation, nounHelp, nounList } from './help.js'
import { Failed, HqClient, Refused, Unreachable } from './hqClient.js'
import { runInput } from './input.js'
import { EXIT, exitForCode, type Io } from './io.js'
import { printable, withoutOwnToken } from './output.js'
import { DEFAULT_LIMIT, callPaged, moreNote, pages, type Paged } from './paging.js'
import { leftOutNote, render } from './render.js'
import { fieldsOf } from './table.js'
import { SetupError, TOKEN_ENV, hqAddressOf, mcpUrlOf, readToken } from './token.js'

export { EXIT, type Io } from './io.js'

/**
 * The options read before any command is known: where hq is and where the token is. `--json`, `--input` and `--help`
 * are read here only before the command's words; after them, they are the client's own only when the command's tool has
 * no flag of that name (so a tool's own `--version` or `--json` is never taken from it).
 */
type Options = {
  hq?: string; tokenFile?: string; json: boolean; fields?: string[]; input?: string; all: boolean; limit?: number
  help: boolean; version: boolean; words: string[]
}

/** What may follow `--json` as its fields, after the command: names separated by commas. */
const FIELDS = /^[A-Za-z_$][\w$.-]*(,[A-Za-z_$][\w$.-]*)*$/

const split = (word: string): [string, string | undefined] =>
  word.startsWith('--') && word.includes('=') ? [word.slice(0, word.indexOf('=')), word.slice(word.indexOf('=') + 1)] : [word, undefined]

export function parseOptions(argv: readonly string[]): Options {
  const options: Options = { json: false, all: false, help: false, version: false, words: [] }
  let leading = true
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i]!
    const [name, inline] = split(word)
    const value = () => {
      const v = inline ?? argv[++i]
      if (v === undefined) throw new UsageError(`${name} needs a value`)
      return v
    }
    // The value is never echoed: a person who typed it on the command line has already shown it to their shell.
    if (name === '--token') throw new UsageError(`The token is never given on the command line. Use agenthix-cli auth login, set ${TOKEN_ENV}, or use --token-file.`)
    if (name === '--hq') options.hq = value()
    else if (name === '--token-file') options.tokenFile = value()
    // Before the command, `--json` takes fields only as `--json=key,title`: a word after it is the command's.
    else if (leading && name === '--json') {
      options.json = true
      if (inline !== undefined) options.fields = fieldsOf(inline)
    } else if (leading && name === '--input') options.input = value()
    else if (leading && (word === '--help' || word === '-h')) options.help = true
    else if (leading && word === '--version') options.version = true
    else {
      leading = false
      options.words.push(word)
    }
  }
  return options
}

/** `--json`, `--input` and `--help` after the command's words: the client's, unless the command's tool has a flag of that name. */
function ownSwitches(command: Command, words: readonly string[], options: Options): string[] {
  const rest: string[] = []
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!
    const [name, inline] = split(word)
    if (word === '-h' || (word === '--help' && !hasFlag(command.tool, 'help'))) {
      options.help = true
    } else if (name === '--json' && !hasFlag(command.tool, 'json')) {
      options.json = true
      const fields = inline ?? (FIELDS.test(words[i + 1] ?? '') ? words[++i] : undefined)
      if (fields !== undefined) options.fields = fieldsOf(fields)
    } else if (pages(command.tool) && word === '--all' && !hasFlag(command.tool, 'all')) {
      options.all = true
    } else if (pages(command.tool) && name === '--limit') {
      // A list that pages: the client's --limit, the most items read across pages. Otherwise, the tool's own.
      options.limit = limitOf(inline ?? words[++i])
    } else if (word === '--all' && !hasFlag(command.tool, 'all')) {
      throw new UsageError(`agenthix-cli ${commandName(command)} answers in one page: --all is for lists that page.`)
    } else if (name === '--input' && !hasFlag(command.tool, 'input')) {
      const file = inline ?? words[++i]
      if (file === undefined) throw new UsageError('--input needs a file, or - for standard input')
      options.input = file
    } else {
      rest.push(word)
    }
  }
  return rest
}

function limitOf(raw: string | undefined): number {
  const n = Number(raw)
  if (raw === undefined || !Number.isInteger(n) || n < 1) throw new UsageError('--limit takes a whole number of items, 1 or more')
  return n
}

export async function run(argv: readonly string[], given: Io): Promise<number> {
  // Whatever is printed passes through here, so no text hq sent reaches the terminal as a control. Nor is the token
  // the client holds ever printed, even where hq echoed it back.
  let held: string | null = null
  const shown = (text: string) => withoutOwnToken(printable(text), held)
  const io: Io = { ...given, out: text => given.out(shown(text)), err: text => given.err(shown(text)) }
  try {
    return await runOrThrow(argv, io, token => { held = token })
  } catch (err) {
    if (err instanceof UsageError) return fail(io, EXIT.usage, err.message)
    if (err instanceof SetupError) return fail(io, EXIT.usage, err.message)
    if (err instanceof Refused) return fail(io, EXIT.refused, err.message)
    if (err instanceof Unreachable) return fail(io, EXIT.unreachable, err.message)
    if (err instanceof Failed) return fail(io, EXIT.failed, err.message)
    return fail(io, EXIT.failed, `Something went wrong: ${err instanceof Error ? err.message : 'unknown error'}`)
  }
}

function fail(io: Io, code: number, message: string): number {
  io.err(printable(message))
  return code
}

async function runOrThrow(argv: readonly string[], io: Io, hold: (token: string) => void): Promise<number> {
  const options = parseOptions(argv)
  if (options.version) {
    io.out(io.version)
    return EXIT.done
  }
  // The client's own commands, before any token is read: auth login is how one is first saved.
  if (options.words[0] === 'auth') return runAuth(options.words.slice(1), options, io, hold)
  const address = hqAddressOf(options.hq, io.env, io.files)?.address
  if (options.words.length === 0) {
    io.out([...INTRO, '', ...USAGE].join('\n'))
    if (!options.help) return EXIT.usage
    // Help with an hq to ask lists what it offers; without one, the general help is all there is.
    if (!address) return EXIT.done
  }

  const token = readToken(io.env, io.files, options.tokenFile)
  hold(token)
  const client = new HqClient(mcpUrlOf(address), token, io.fetch, io.version)
  const commands = commandsOf(await client.tools())

  if (options.words.length === 0) {
    io.out(['', 'Commands:', ...nounList(commands)].join('\n'))
    return EXIT.done
  }
  const found = findCommand(commands, options.words)
  if (!found) {
    // hq offers a connection only the tools its permissions cover: a command may be missing for that reason alone.
    const off = client.permissionsOff()
    // A noun said in the singular or the plural when hq has the other is a slip, not a permission.
    const said = options.words[0]!
    const meant = commands.find(c => c.noun === `${said}s` || `${c.noun}s` === said)?.noun
    const missing = `No command ${options.words.slice(0, 2).join(' ')} for this connection.` +
      (meant ? ` Did you mean ${meant}?` : '') + ' See: agenthix-cli --help' +
      (off && !meant ? `, which lists what there is. If it should be there: ${off} Its person can turn them on in hq under Settings → Connections.` : '')
    const noun = commands.filter(c => c.noun === options.words[0])
    if (noun.length > 0) {
      const asked = (options.help || options.words.slice(1).every(w => w === '--help' || w === '-h')) && options.words.length <= 2
      io.out(nounHelp(options.words[0]!, noun))
      if (asked) return EXIT.done
      if (options.words.length > 1) io.err(missing)
      return EXIT.usage
    }
    throw new UsageError(missing)
  }
  const rest = ownSwitches(found.command, found.rest, options)
  if (options.help) {
    io.out(commandHelp(found.command))
    return EXIT.done
  }

  // Read before the arguments are, since standard input is read only as it arrives.
  const piped = rest.some((w, i) => /^--.+-file=-$/.test(w) || (w === '-' && /^--.+-file$/.test(rest[i - 1] ?? '')))
  if (piped && options.input === '-') throw new UsageError('Standard input can be read once: give --input or the text a file.')
  const stdin = piped ? await inputOf('-', io) : ''
  const args = argumentsOf(found.command, rest, file => (file === '-' ? stdin : readText(file, io)))
  const mode = { json: options.json, fields: options.fields }
  const notice = deprecation(found.command)
  if (notice) io.err(printable(notice))
  const tool = found.command.tool
  const paging = { all: options.all, limit: options.limit ?? DEFAULT_LIMIT }
  const call = (callArgs: Record<string, unknown>): Promise<Paged> =>
    pages(tool) ? callPaged(client, tool, callArgs, paging) : client.call(tool.name, callArgs)
  if (options.input !== undefined) return runInput(call, found.command, args, await inputOf(options.input, io), mode, io)
  checkNeeded(found.command, args)
  const result = await call(args)
  if (result.error) return fail(io, exitForCode(result.code), result.text || 'hq could not do it.')
  io.out(render(result.text, mode))
  const leftOut = leftOutNote(result.text, mode)
  if (leftOut) io.err(leftOut)
  const more = moreNote(result)
  if (more) io.err(more)
  return EXIT.done
}

async function inputOf(file: string, io: Io): Promise<string> {
  if (file === '-') {
    if (!io.stdin) throw new UsageError('There is no standard input to read.')
    return io.stdin.read()
  }
  return readText(file, io)
}

function readText(file: string, io: Io): string {
  const text = io.files.read(file)
  if (text === null) throw new UsageError(`Can't read ${file}.`)
  return text
}
