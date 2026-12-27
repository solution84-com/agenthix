import { describe, it, expect } from 'vitest'
import { UsageError, argumentsOf, checkNeeded, commandsOf, findCommand, flagHelp, type Tool } from '../commands.js'

const TOOLS: Tool[] = [
  { name: 'list_tasks', description: 'Tasks.', inputSchema: { type: 'object', properties: { projectId: { type: 'string' }, limit: { type: 'number' } }, required: ['projectId'] } },
  {
    name: 'update_task',
    description: 'Change a task.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' }, milestone: { type: ['string', 'null'] }, reason: { type: 'string' },
        labels: { type: 'array', items: { type: 'string' } }, queue: { type: 'boolean' },
      },
      required: ['taskId'],
    },
  },
  { name: 'list_milestones', inputSchema: { type: 'object', properties: { projectId: { type: 'string' } }, required: ['projectId'] } },
  { name: 'read_knowledge', inputSchema: { type: 'object', properties: { page: { type: 'string' }, offset: { type: 'integer' } }, required: ['page'] } },
  { name: 'search_knowledge', inputSchema: { type: 'object', properties: { pattern: { type: 'string' }, '-i': { type: 'boolean' }, output_mode: { type: 'string', enum: ['content', 'count'] } } } },
  { name: 'get_org', inputSchema: { type: 'object', properties: {} } },
  {
    name: 'publish_artefact',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' }, id: { type: 'string' }, remove: { type: 'array', items: { type: 'string' } }, replaceAll: { type: 'boolean' },
        files: { type: 'array', items: { type: 'object', properties: { path: { type: 'string' }, text: { type: 'string' } } } },
      },
      required: ['projectId'],
    },
  },
  { name: 'ping', inputSchema: { type: 'object', properties: {} } },
]

const commands = commandsOf(TOOLS)
const find = (...words: string[]) => findCommand(commands, words)

describe('commands are made from the tools hq offers, grouped by noun @SC-2493', () => {
  it('names each tool <noun> <verb>, the noun in its plural when hq has one', () => {
    const names = commands.map(c => `${c.noun} ${c.verb}`)
    expect(names).toEqual(expect.arrayContaining(['tasks list', 'tasks update', 'milestones list', 'knowledge read', 'knowledge search', 'org get']))
    expect(find('tasks', 'update')?.command.tool.name).toBe('update_task')
    expect(find('ping')?.command.tool.name).toBe('ping')
  })

  it('a verb of more than one word keeps the noun other tools use', () => {
    const more = commandsOf(['create_task', 'update_task', 'list_tasks', 'get_task_details', 'set_task_schedule', 'fetch_my_queued_tasks']
      .map(name => ({ name, inputSchema: { type: 'object', properties: {} } })))
    const names = more.map(c => `${c.noun} ${c.verb}`)
    expect(names).toEqual(expect.arrayContaining(['tasks get-details', 'tasks set-schedule', 'tasks fetch-my-queued', 'tasks create', 'tasks list']))
    expect(names.some(n => /task-details|task-schedule|queued-tasks/.test(n))).toBe(false)
  })

  it('takes a tool by its own name too', () => {
    expect(find('update_task', 'SHOP-1')).toMatchObject({ command: { tool: { name: 'update_task' } }, rest: ['SHOP-1'] })
  })

  it('reads flags from the schema: the first required one may be given alone, --project for projectId', () => {
    const update = find('tasks', 'update')!
    expect(argumentsOf(update.command, ['SHOP-120', '--milestone', 'Checkout rebuilt', '--reason=Moved'])).toEqual({ taskId: 'SHOP-120', milestone: 'Checkout rebuilt', reason: 'Moved' })
    expect(argumentsOf(find('milestones', 'list')!.command, ['--project', 'SHOP'])).toEqual({ projectId: 'SHOP' })
    expect(argumentsOf(find('tasks', 'list')!.command, ['--project-id', 'SHOP', '--limit', '5'])).toEqual({ projectId: 'SHOP', limit: 5 })
  })

  it('reads switches, lists, null and a flag named with a dash or an underscore', () => {
    const update = find('tasks', 'update')!.command
    expect(argumentsOf(update, ['T-1', '--queue', '--labels', 'a', '--labels', 'b', '--milestone', 'null'])).toEqual({ taskId: 'T-1', queue: true, labels: ['a', 'b'], milestone: null })
    expect(argumentsOf(update, ['T-1', '--no-queue'])).toEqual({ taskId: 'T-1', queue: false })
    expect(argumentsOf(find('knowledge', 'search')!.command, ['--pattern', 'x', '--i', 'false', '--output-mode', 'count'])).toEqual({ pattern: 'x', '-i': false, output_mode: 'count' })
  })

  it('refuses an unknown flag, a second bare argument and a number that is not one', () => {
    const update = find('tasks', 'update')!.command
    expect(() => argumentsOf(update, ['T-1', '--nope', 'x'])).toThrow(UsageError)
    expect(() => argumentsOf(update, ['T-1', 'T-2'])).toThrow(UsageError)
    expect(() => argumentsOf(find('tasks', 'list')!.command, ['--limit', 'five'])).toThrow(UsageError)
    expect(() => argumentsOf(update, ['T-1', '--reason'])).toThrow(/needs a value/)
  })

  it('says which needed flag is missing, and passes over one with a value of its own', () => {
    expect(() => checkNeeded(find('tasks', 'list')!.command, { limit: 5 })).toThrow('Needs --project-id. See: agenthix-cli tasks list --help')
    const note: Tool = { name: 'create_note', inputSchema: { type: 'object', properties: { title: { type: 'string' }, text: { type: 'string' }, kind: { type: 'string', default: 'plain' } }, required: ['title', 'text', 'kind'] } }
    const create = commandsOf([note])[0]!
    expect(() => checkNeeded(create, {})).toThrow('Needs --title and --text.')
    expect(() => checkNeeded(create, { title: 'A', text: 'b' })).not.toThrow()
  })

  it('sends files by path with --file, for a tool that takes a list of files', () => {
    const publish = findCommand(commands, ['publish_artefact'])!.command
    const textOf = (file: string) => (file === 'photo.png' ? '\uFFFDPNG' : `words of ${file}`)
    expect(argumentsOf(publish, ['--project', 'SHOP', '--file', 'out/data.json', '--file=images/a.svg=./a.svg', '--remove', 'old.json', '--replace-all'], textOf)).toEqual({
      projectId: 'SHOP', remove: ['old.json'], replaceAll: true,
      files: [{ path: 'data.json', text: 'words of out/data.json' }, { path: 'images/a.svg', text: 'words of ./a.svg' }],
    })
    expect(() => argumentsOf(publish, ['--file', 'photo.png'], textOf)).toThrow(/isn't a text file/)
    expect(() => argumentsOf(publish, ['--file', 'a='], textOf)).toThrow(/needs a file/)
    expect(() => argumentsOf(find('tasks', 'update')!.command, ['T-1', '--file', 'x'], textOf)).toThrow(/Unknown option/)
  })

  it('takes text from a file with -file after the flag, and only for a flag that takes text', () => {
    const update = find('tasks', 'update')!.command
    const textOf = (file: string) => `words of ${file}`
    expect(argumentsOf(update, ['T-1', '--reason-file', 'why.md'], textOf)).toEqual({ taskId: 'T-1', reason: 'words of why.md' })
    expect(argumentsOf(update, ['T-1', '--reason-file=-'], textOf)).toEqual({ taskId: 'T-1', reason: 'words of -' })
    expect(() => argumentsOf(update, ['T-1', '--queue-file', 'x'], textOf)).toThrow(/Unknown option/)
    expect(() => argumentsOf(find('knowledge', 'search')!.command, ['--output-mode-file', 'x'], textOf)).toThrow(/Unknown option/)
    expect(() => argumentsOf(update, ['T-1', '--reason', 'a', '--reason-file', 'b'], textOf)).toThrow(/once/)
    expect(() => argumentsOf(update, ['T-1', '--reason-file'], textOf)).toThrow(/needs a value/)
  })
})

describe('a list of records is given as JSON @SC-2493', () => {
  it('reads --statuses as a JSON list, as create_org_task_type takes it', () => {
    const create: Tool = {
      name: 'create_org_task_type',
      inputSchema: {
        type: 'object',
        properties: { name: { type: 'string' }, statuses: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, state: { type: 'string' } } } } },
        required: ['name'],
      },
    }
    const command = findCommand(commandsOf([create, { name: 'list_org_task_types' }]), ['org-task-types', 'create'])!.command
    expect(argumentsOf(command, ['Bug', '--statuses', '[{"name":"Open","state":"TODO"}]'])).toEqual({ name: 'Bug', statuses: [{ name: 'Open', state: 'TODO' }] })
    expect(() => argumentsOf(command, ['Bug', '--statuses', '[not json'])).toThrow(UsageError)
  })

  it('of numbers is one flag for each, or JSON', () => {
    const ask: Tool = { name: 'ask_question', inputSchema: { type: 'object', properties: { recommended: { type: 'array', items: { type: 'integer' } } } } }
    const { command } = findCommand(commandsOf([ask]), ['question', 'ask'])!
    expect(argumentsOf(command, ['--recommended', '2'])).toEqual({ recommended: [2] })
    expect(argumentsOf(command, ['--recommended', '1', '--recommended', '3'])).toEqual({ recommended: [1, 3] })
    expect(argumentsOf(command, ['--recommended', '[1,3]'])).toEqual({ recommended: [1, 3] })
    expect(() => argumentsOf(command, ['--recommended', 'Drop it'])).toThrow('--recommended takes a number')
  })

  it('or one flag for each, as JSON or as its one needed text; the help says how, and so does a refusal', () => {
    const option = { type: 'object', properties: { label: { type: 'string' }, detail: { type: 'string' } }, required: ['label'] }
    const ask: Tool = { name: 'ask_question', inputSchema: { type: 'object', properties: { question: { type: 'string' }, options: { type: 'array', items: option, description: 'The choices' } }, required: ['question'] } }
    const command = findCommand(commandsOf([ask]), ['question', 'ask'])!.command
    expect(argumentsOf(command, ['When?', '--options', 'In May', '--options', '{"label":"In June","detail":"Later"}'])).toEqual({ question: 'When?', options: [{ label: 'In May' }, { label: 'In June', detail: 'Later' }] })
    expect(flagHelp(ask).find(f => f.flag === '--options')!.description).toBe('The choices. Give the flag once for each, as {"label": "…", "detail": "…"}, or just its label; or a JSON list of them')
    const both: Tool = { ...ask, inputSchema: { type: 'object', properties: { options: { type: 'array', items: { ...option, required: ['label', 'detail'] } } } } }
    expect(() => argumentsOf(findCommand(commandsOf([both]), ['ask_question'])!.command, ['--options', 'In May'])).toThrow('--options takes JSON such as {"label": "…", "detail": "…"}')
  })
})
