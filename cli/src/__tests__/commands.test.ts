import { describe, it, expect } from 'vitest'
import { UsageError, argumentsOf, commandsOf, findCommand, type Tool } from '../commands.js'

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
})
