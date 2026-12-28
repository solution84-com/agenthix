/** The client's help: its own, and what it makes of the commands and tools of the hq it talks to. */
import { commandName, flagHelp, type Command } from './commands.js'
import { printable } from './output.js'
import { HQ_ENV, TOKEN_ENV, TOKEN_FILE_ENV } from './token.js'

export const INTRO = [
  'agenthix-cli works inside hq as you, through one of your own connections: it can do what the connection lets',
  'it do, and nothing more. (The agenthix command is another tool: it looks after a machine where hq or a site is',
  'installed.)',
]

export const AUTH_USAGE = [
  '  agenthix-cli auth login [--hq <address>]   sign in: reads a connection token from standard input, or asks',
  '                                             for it without showing it, checks it with hq and saves it',
  '  agenthix-cli auth status                   which hq and connection are used, and whether the token works',
  '  agenthix-cli auth logout                   removes the saved token and address',
]

export const USAGE = [
  'Usage:',
  '  agenthix-cli <noun> <verb> [argument] [--flag value …] [--json [fields]] [--limit <n> | --all] [--input <file>]',
  '  agenthix-cli <noun> --help             the commands for one noun',
  '  agenthix-cli <noun> <verb> --help      one command, its flags and what it does',
  ...AUTH_USAGE,
  '',
  'Options:',
  `  --hq <address>        hq's address, e.g. https://hq.example.com (or ${HQ_ENV}, or the one auth login saved)`,
  `  --token-file <path>   a file holding the connection token, readable only by you (or ${TOKEN_FILE_ENV})`,
  '  --json                print the whole answer as JSON',
  '  --json key,title      print only these fields of each item, as JSON',
  '  --limit <n>, --all    for a list that pages: read across pages to n items (50 by default), or to its end',
  '  --<flag>-file <path>  give a flag that takes text the words of a file; - reads standard input',
  '  --file <path>         for a command that takes files: send this text file, by its own name or as <name>=<path>',
  '  --input <file>        run the command once for each line of a file of JSON lines, each line its arguments',
  '                        over the flags given; - reads standard input. One result line each, then a count',
  '  --help, --version',
  '',
  `The token is read from ${TOKEN_ENV} or from a file, never from the command line: auth login saves it for you.`,
  'Make a connection in hq under Settings → Connections, with the permissions this tool needs.',
  '',
  'Exit codes: 0 done, 1 failed, 2 wrong usage, 3 refused by hq, 4 not found, 5 hq unreachable (try again later).',
  'With --input: 0 when every line was done; else the code every failed line shares, or 1 when they differ.',
]

function summary(command: Command): string {
  const first = (command.tool.description ?? '').split(/(?<=\.)\s/)[0] ?? ''
  return printable(first.replace(/\s+/g, ' '))
}

export function nounList(commands: readonly Command[]): string[] {
  const byNoun = new Map<string, string[]>()
  for (const c of commands) byNoun.set(c.noun, [...(byNoun.get(c.noun) ?? []), c.noun === c.tool.name ? '' : c.verb])
  const width = Math.max(...[...byNoun.keys()].map(n => n.length))
  return [...byNoun].map(([noun, verbs]) => `  ${printable(noun).padEnd(width)}  ${printable(verbs.filter(Boolean).join(', '))}`)
}

export function nounHelp(noun: string, commands: readonly Command[]): string {
  return [`Commands for ${printable(noun)}:`, ...commands.map(c => `  ${printable(commandName(c))}  ${summary(c)}`)].join('\n')
}

export function commandHelp(command: Command): string {
  const flags = flagHelp(command.tool)
  const width = Math.max(0, ...flags.map(f => f.flag.length + f.kind.length + 1))
  return [
    printable(`agenthix-cli ${commandName(command)}   (the tool ${command.tool.name})`),
    '',
    printable(command.tool.description ?? ''),
    '',
    ...(flags.length ? ['Flags:', ...flags.map(f => `  ${printable(`${f.flag} ${f.kind}`).padEnd(width)}  ${f.required ? '(required) ' : ''}${printable(f.description)}`)] : ['No flags.']),
  ].join('\n')
}

/** A tool hq marks deprecated is deprecated here with the same words. */
export function deprecation(command: Command): string | null {
  const description = command.tool.description ?? ''
  const sentence = description.split(/(?<=\.)\s/).find(s => /\bdeprecated\b/i.test(s))
  return sentence ? `Note: ${sentence.trim()}` : null
}
