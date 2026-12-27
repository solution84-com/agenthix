/**
 * The commands, made from the tools the hq offers a connection: nothing here names a tool. A tool
 * `<verb>_<noun>` is the command `<noun> <verb>`, its noun in the plural when hq has another tool for the plural
 * (`update_task` and `list_tasks` are both under `tasks`), and its arguments are flags from its input schema. A tool's
 * own name is a command too, so a script can call it exactly as MCP names it. A verb of more than one word keeps the
 * noun other tools use: `set_task_schedule` is `tasks set-schedule`.
 */

export type JsonSchema = {
  type?: string | string[]
  description?: string
  properties?: Record<string, JsonSchema>
  required?: string[]
  items?: JsonSchema
  enum?: unknown[]
  anyOf?: JsonSchema[]
  default?: unknown
}

export type Tool = { name: string; description?: string; inputSchema?: JsonSchema }

export type Command = { noun: string; verb: string; tool: Tool }

export class UsageError extends Error {}

export function commandsOf(tools: readonly Tool[]): Command[] {
  const plain = tools.map(tool => {
    const [verb, ...rest] = tool.name.split('_')
    return { tool, verb: verb ?? tool.name, noun: rest.join('-') }
  })
  const known = new Set(plain.map(s => s.noun).filter(Boolean))
  // A verb of more than one word (`set_task_schedule`, `fetch_my_queued_tasks`): when the plain split's noun is no
  // other tool's, the longest run of its words that is another tool's noun is the noun, and the rest is the verb.
  const split = plain.map(s => {
    if (plain.filter(o => o.noun === s.noun).length > 1) return s
    const words = s.tool.name.split('_')
    for (let len = words.length - 1; len >= 1; len--) {
      for (let at = 1; at + len <= words.length; at++) {
        const noun = words.slice(at, at + len).join('-')
        if (noun !== s.noun && (known.has(noun) || known.has(`${noun}s`))) {
          return { tool: s.tool, verb: [...words.slice(0, at), ...words.slice(at + len)].join('-'), noun }
        }
      }
    }
    return s
  })
  const nouns = new Set(split.map(s => s.noun))
  return split
    .map(({ tool, verb, noun }) => ({ tool, verb, noun: !noun ? tool.name : nouns.has(`${noun}s`) ? `${noun}s` : noun }))
    .sort((a, b) => a.noun.localeCompare(b.noun) || a.verb.localeCompare(b.verb))
}

/** The command `words` name, and the words left over for its flags: `tasks update SHOP-1 …` or `update_task SHOP-1 …`. */
export function findCommand(commands: readonly Command[], given: readonly string[]): { command: Command; rest: string[] } | null {
  // "tasks list" handed over as one word, as a script's variable often is.
  const words = [...(given[0]?.trim().split(/\s+/) ?? []), ...given.slice(1)]
  const [first, second, ...after] = words
  const byName = commands.find(c => c.tool.name === first)
  if (byName) return { command: byName, rest: words.slice(1) }
  const named = commands.find(c => c.noun === first && c.verb === second)
  return named ? { command: named, rest: after } : null
}

/** `projectId` → `project-id`, `output_mode` → `output-mode`, `-i` → `i`. */
export function flagOf(property: string): string {
  return property.replace(/^-+/, '').replace(/_/g, '-').replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
}

type Flag = { property: string; schema: JsonSchema }

function flagsOf(tool: Tool): Map<string, Flag> {
  const flags = new Map<string, Flag>()
  const properties = tool.inputSchema?.properties ?? {}
  for (const [property, schema] of Object.entries(properties)) flags.set(flagOf(property), { property, schema })
  // `--project` for `projectId`, as people say it, unless the tool has a `project` of its own.
  for (const [property, schema] of Object.entries(properties)) {
    const short = flagOf(property).replace(/-id$/, '')
    if (short !== flagOf(property) && !flags.has(short)) flags.set(short, { property, schema })
  }
  return flags
}

/** Whether the tool takes `--<flag>` itself. */
export function hasFlag(tool: Tool, flag: string): boolean {
  return flagsOf(tool).has(flag)
}

/** `--<flag>-file` gives a text argument from a file, so a page's words need no quoting; a tool's own flag of that name comes first. */
function fileFlagOf(flags: ReadonlyMap<string, Flag>, name: string): Flag | undefined {
  if (!name.endsWith('-file') || flags.has(name)) return undefined
  const flag = flags.get(name.slice(0, -'-file'.length))
  return flag && !flag.schema.enum && typesOf(flag.schema).includes('string') ? flag : undefined
}

/** `--file <path>` adds a text file to the tool's list of files (`{ path, text }`), for a tool with such a list and no `file` of its own. */
function fileListOf(flags: ReadonlyMap<string, Flag>, name: string): Flag | undefined {
  if (name !== 'file' || flags.has(name)) return undefined
  const files = flags.get('files')
  const item = files?.schema.items?.properties
  return files && typesOf(files.schema).includes('array') && item?.path && item.text ? files : undefined
}

/** `data.json`, sent by its own name, or `images/chart.svg=./chart.svg` to name it in the tool's list. */
function namedFile(raw: string, textOf: (file: string) => string): { path: string; text: string } {
  const eq = raw.indexOf('=')
  const from = raw.slice(eq + 1)
  const path = eq === -1 ? from.split(/[\\/]/).pop()! : raw.slice(0, eq)
  if (!path || !from || from === '-') throw new UsageError('--file needs a file, or <name>=<file>')
  const text = textOf(from)
  if (/[\0\uFFFD]/.test(text)) throw new UsageError(`${from} isn't a text file, so it can't be sent as text`)
  return { path, text }
}

/** The one argument a command takes without a flag: its first required one, as `tasks update SHOP-120`. */
export function positionalOf(tool: Tool): string | null {
  const properties = Object.keys(tool.inputSchema?.properties ?? {})
  const required = new Set(tool.inputSchema?.required ?? [])
  return properties.find(p => required.has(p)) ?? null
}

function typesOf(schema: JsonSchema): string[] {
  if (schema.anyOf) return schema.anyOf.flatMap(typesOf)
  if (Array.isArray(schema.type)) return schema.type
  return schema.type ? [schema.type] : []
}

/** The record each item of a list flag is, as JSON to copy: `{"label": "…", "detail": "…"}`; null when its items are plain. */
function recordShape(schema: JsonSchema): string | null {
  const properties = schema.items?.properties
  if (!properties || !typesOf(schema).includes('array')) return null
  const sample = (s: JsonSchema) => (typesOf(s).includes('number') || typesOf(s).includes('integer') ? '1' : typesOf(s).includes('boolean') ? 'true' : '"…"')
  return `{${Object.entries(properties).map(([name, s]) => `"${name}": ${sample(s)}`).join(', ')}}`
}

/** One item of a list flag: a record given as JSON, or plain words for a record that needs only one text, as `--options "Yes"`. */
function itemFor(flag: string, schema: JsonSchema, raw: string): unknown {
  const shape = recordShape(schema)
  if (!shape) return schema.items ? valueFor(flag, schema.items, raw) : raw
  if (raw.trimStart().startsWith('{')) {
    try {
      return JSON.parse(raw)
    } catch {
      throw new UsageError(`--${flag} takes JSON such as ${shape}`)
    }
  }
  const needed = schema.items!.required ?? []
  if (needed.length === 1 && typesOf(schema.items!.properties![needed[0]!] ?? {}).includes('string')) return { [needed[0]!]: raw }
  throw new UsageError(`--${flag} takes JSON such as ${shape}`)
}

function valueFor(flag: string, schema: JsonSchema, raw: string): unknown {
  const types = typesOf(schema)
  if (raw === 'null' && types.includes('null')) return null
  if (types.includes('number') || types.includes('integer')) {
    const n = Number(raw)
    if (raw.trim() === '' || !Number.isFinite(n)) throw new UsageError(`--${flag} takes a number`)
    return n
  }
  if (types.includes('boolean') && !types.includes('string')) {
    if (raw === 'true') return true
    if (raw === 'false') return false
    throw new UsageError(`--${flag} takes true or false`)
  }
  if (types.includes('object') || (types.includes('array') && raw.trimStart().startsWith('['))) {
    try {
      return JSON.parse(raw)
    } catch {
      throw new UsageError(`--${flag} takes JSON`)
    }
  }
  return types.includes('array') ? itemFor(flag, schema, raw) : raw
}

const noFiles = (file: string): string => { throw new UsageError(`Can't read ${file}.`) }

/** The tool's arguments from the words after the command. Unknown flags are refused, never passed on. `textOf` reads a `--<flag>-file`. */
export function argumentsOf(command: Command, words: readonly string[], textOf: (file: string) => string = noFiles): Record<string, unknown> {
  const tool = command.tool
  const flags = flagsOf(tool)
  const args: Record<string, unknown> = {}
  const positional = positionalOf(tool)
  let positionalUsed = false
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!
    if (!word.startsWith('--')) {
      if (!positional || positionalUsed) throw new UsageError(`Unexpected argument. See: agenthix-cli ${commandName(command)} --help`)
      args[positional] = valueFor(flagOf(positional), tool.inputSchema!.properties![positional]!, word)
      positionalUsed = true
      continue
    }
    const eq = word.indexOf('=')
    const name = word.slice(2, eq === -1 ? undefined : eq)
    const negated = name.startsWith('no-') && !flags.has(name) ? flags.get(name.slice(3)) : undefined
    const fromFile = fileFlagOf(flags, name)
    const fileList = fileListOf(flags, name)
    const flag = flags.get(name) ?? negated ?? fromFile ?? fileList
    if (!flag) throw new UsageError(`Unknown option --${name}. See: agenthix-cli ${commandName(command)} --help`)
    const types = typesOf(flag.schema)
    const isSwitch = types.includes('boolean') && !types.includes('string')
    if (negated) {
      if (!isSwitch) throw new UsageError(`Unknown option --${name}`)
      args[flag.property] = false
      continue
    }
    let raw: string | undefined
    if (eq !== -1) raw = word.slice(eq + 1)
    else if (isSwitch && (words[i + 1] === undefined || words[i + 1]!.startsWith('--'))) raw = 'true'
    else raw = words[++i]
    if (raw === undefined) throw new UsageError(`--${name} needs a value`)
    if (fromFile) {
      if (raw === '') throw new UsageError(`--${name} needs a file`)
      if (flag.property in args) throw new UsageError(`Give --${flagOf(flag.property)} or --${name}, once`)
      args[flag.property] = textOf(raw)
      continue
    }
    const value = fileList ? namedFile(raw, textOf) : valueFor(name, flag.schema, raw)
    // A list flag given again adds to the list.
    if (types.includes('array') && !Array.isArray(value)) {
      const held = args[flag.property]
      args[flag.property] = [...(Array.isArray(held) ? held : []), value]
    } else {
      args[flag.property] = value
    }
  }
  return args
}

/** Refuses a call that lacks something its tool needs, naming the flags. Not for --input, whose lines bring their own. */
export function checkNeeded(command: Command, args: Record<string, unknown>): void {
  const { required = [], properties = {} } = command.tool.inputSchema ?? {}
  const missing = required.filter(p => !(p in args) && properties[p]?.default === undefined)
  if (missing.length) throw new UsageError(`Needs ${missing.map(p => `--${flagOf(p)}`).join(' and ')}. See: agenthix-cli ${commandName(command)} --help`)
}

export function commandName(command: Command): string {
  return command.noun === command.tool.name ? command.tool.name : `${command.noun} ${command.verb}`
}

/** How a list is given, which its kind alone doesn't say. */
function listHint(schema: JsonSchema): string {
  if (!typesOf(schema).includes('array')) return ''
  const shape = recordShape(schema)
  if (!shape) return 'Give the flag once for each, or a JSON list'
  const plain = (schema.items!.required ?? []).length === 1 ? `, or just its ${schema.items!.required![0]}` : ''
  return `Give the flag once for each, as ${shape}${plain}; or a JSON list of them`
}

/** The flags a command takes, for its help: each flag, its kind, whether it is required, and hq's words for it. */
export function flagHelp(tool: Tool): { flag: string; kind: string; required: boolean; description: string }[] {
  const required = new Set(tool.inputSchema?.required ?? [])
  const file = fileListOf(flagsOf(tool), 'file')
    ? [{ flag: '--file', kind: 'path', required: false, description: 'A text file to send, by its own name, or as <name>=<path>; give it again for more' }] : []
  return [...Object.entries(tool.inputSchema?.properties ?? {}).map(([property, schema]) => ({
    flag: `--${flagOf(property)}`,
    kind: schema.enum ? schema.enum.map(String).join('|') : typesOf(schema).filter(t => t !== 'null').join('|') || 'value',
    required: required.has(property),
    description: [schema.description ?? '', listHint(schema)].filter(Boolean).join('. '),
  })), ...file]
}
