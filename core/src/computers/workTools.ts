/**
 * The agent's tools for working on the Computer it has joined (adr-0243): the same for every harness. The site serves
 * them itself: its gate decides each call, and what is done, is done in the Computer
 * (computer/system/usr/local/lib/agenthix/tools.mjs). They need no permission of their own: joining a Computer is it.
 */

/** Waited for at the most, in seconds, before a call answers: a harness gives up on one that is silent for longer. */
export const COMPUTER_LONGEST_WAIT = 240

export type ComputerWorkArg = { type: 'string' | 'number' | 'boolean'; description: string; optional?: true }
export type ComputerWorkTool = {
  /** What the Computer knows it by. */
  ask: string
  description: string
  args: Record<string, ComputerWorkArg>
}

const FILE: ComputerWorkArg = { type: 'string', description: 'From your folder on the Computer, or absolute' }

export const COMPUTER_WORK_TOOLS = {
  computer_run: {
    ask: 'run',
    description:
      'Run a shell command on the Computer you joined with start_computer. It is yours to use fully: Docker works, and ' +
      'sudo needs no password. Answers its output and exit code. If it has not ended within waitSeconds it goes on, and ' +
      'its id is answered: ask computer_command about it. Start a server this way too, with a short waitSeconds.',
    args: {
      command: { type: 'string', description: 'For bash' },
      folder: { type: 'string', optional: true, description: 'Where to run it; your folder if not given' },
      waitSeconds: { type: 'number', optional: true, description: `How long to wait for it to end: 120 if not given, at most ${COMPUTER_LONGEST_WAIT}` },
    },
  },
  computer_command: {
    ask: 'command',
    description:
      'What a command started with computer_run has said since you last asked, and whether it has ended. Without an id, ' +
      'your latest commands.',
    args: {
      id: { type: 'string', optional: true, description: 'From computer_run' },
      waitSeconds: { type: 'number', optional: true, description: `How long to wait for it to end: 60 if not given, at most ${COMPUTER_LONGEST_WAIT}` },
      stop: { type: 'boolean', optional: true, description: 'Stop it, and all it started' },
    },
  },
  computer_read: {
    ask: 'read',
    description: 'Read a text file on the Computer, with line numbers, or list a folder.',
    args: {
      path: FILE,
      offset: { type: 'number', optional: true, description: 'The first line to read, from 1' },
      limit: { type: 'number', optional: true, description: 'How many lines' },
    },
  },
  computer_write: {
    ask: 'write',
    description: 'Write a whole file on the Computer, making its folders.',
    args: { path: FILE, content: { type: 'string', description: 'All of it' } },
  },
  computer_edit: {
    ask: 'edit',
    description:
      'Replace text in a file on the Computer. The old text must match exactly, without the line numbers, and be in the ' +
      'file once unless all is set.',
    args: {
      path: FILE,
      old: { type: 'string', description: 'The text to replace' },
      new: { type: 'string', description: 'What replaces it' },
      all: { type: 'boolean', optional: true, description: 'Replace it everywhere in the file' },
    },
  },
  computer_search: {
    ask: 'search',
    description: 'Search the text of files on the Computer with a regular expression (ripgrep).',
    args: {
      pattern: { type: 'string', description: 'What to look for' },
      path: { ...FILE, optional: true, description: 'A file or folder; your folder if not given' },
      files: { type: 'string', optional: true, description: 'Only files whose name matches, such as *.ts' },
      ignoreCase: { type: 'boolean', optional: true, description: 'Ignore case' },
      around: { type: 'number', optional: true, description: 'Lines to show before and after each' },
    },
  },
  computer_files: {
    ask: 'files',
    description: 'List the files under a folder on the Computer.',
    args: {
      pattern: { type: 'string', optional: true, description: 'Only those that match, such as src/**/*.ts' },
      path: { ...FILE, optional: true, description: 'Your folder if not given' },
    },
  },
} as const satisfies Record<string, ComputerWorkTool>
export type ComputerWorkToolName = keyof typeof COMPUTER_WORK_TOOLS
export const COMPUTER_WORK_TOOL_NAMES = Object.keys(COMPUTER_WORK_TOOLS) as ComputerWorkToolName[]

/** What the site asks hq before it does any of it, for the calling run: the site's own, never shown to an agent. */
export const COMPUTER_IN_USE = 'computer_in_use'
export type ComputerInUse =
  | { computerId: string; state: 'waiting' | 'starting' | 'running' | 'ending'; place?: number; work: ComputerWork }
  | { computerId: null }

/** One piece of work on a Computer: a conversation's or a task's. */
export type ComputerWork = {
  /** Names its folder: lower-case letters, digits and hyphens. */
  name: string
  branch: string
  /** What its branch starts from in each workspace where that is not the main one: the branch the work has there. */
  from: Record<string, string>
  /** Whom its commits name. */
  author: { name: string; email: string }
}
/** Where it is, under the home folder of the user that works there. */
export const computerFolder = (work: Pick<ComputerWork, 'name'>): string => `~/work/${work.name}`
