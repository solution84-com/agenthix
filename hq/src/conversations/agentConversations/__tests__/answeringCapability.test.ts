/**
 * An answering run changes nothing, held by hq on its own (the unit's agent conversations spec, security rule 1):
 * its capability is derived from the session row, so a renewal keeps it; its permissions give no write, web or memory
 * tool even to a bypassed agent; and the data path refuses every operation but the reads, an operation added later
 * included. Every operation in the registry is tried.
 */
import { describe, expect, it } from 'vitest'
import { ANSWERING_PLATFORM_TOOLS, type CapabilityEffectivePermissions } from '@agenthix/core'
import { operations } from '../../../server/controlplane/operations'
import { answeringClaimOf, answeringClaims, answeringPermissions, refuseAnsweringCall } from '../answeringCapability'

const session = { id: 's1', sessionType: 'answer', primaryOwnerType: 'project', primaryOwnerId: 'pay', primaryWorkspaceId: null, taskId: null, conversationId: 'c1' }
const claims = { answering: { conversationId: 'c1', projectId: 'pay' } }

/** The reads an answering run keeps: each reads inside its run's one project and returns nothing of a person. */
const REVIEWED_READS = ['get_task_details', 'list_tasks', 'list_boards', 'get_board', 'list_milestones', 'search_knowledge', 'read_knowledge', 'find_tools']

describe("an answering session's claim @SC-2294", () => {
  it('is derived from the row, for a project’s own files only', () => {
    expect(answeringClaimOf(session)).toEqual({ conversationId: 'c1', projectId: 'pay' })
    expect(answeringClaimOf({ ...session, sessionType: 'chat' })).toBeNull()
    for (const bad of [{ conversationId: null }, { primaryOwnerType: 'user' }, { primaryWorkspaceId: 'w1' }, { taskId: 't1' }]) {
      expect(() => answeringClaimOf({ ...session, ...bad })).toThrow(/not signed/)
    }
  })

  it('narrows the permissions it is signed with, and leaves any other session’s alone', () => {
    const p: CapabilityEffectivePermissions = { bypassed: true, allowedTools: [], allowedBashPatterns: [], neverTools: [] }
    expect(answeringClaims({ ...session, sessionType: 'task' }, p)).toEqual({ permissions: p })
    expect(answeringClaims(session, p).answering).toEqual(claims.answering)
    expect(answeringClaims(session, p).permissions.bypassed).toBe(false)
  })
})

describe("an answering run's permissions", () => {
  it('give a bypassed agent the reading tools only: no write, no web, no shell', () => {
    const p = answeringPermissions({ bypassed: true, allowedTools: [], allowedBashPatterns: [{ pattern: '*', state: 'always' }], neverTools: [] })
    expect(p.bypassed).toBe(false)
    expect(p.allowedTools.filter(t => t.state === 'always').map(t => t.name).sort()).toEqual(
      ['find_tools', 'get_board', 'get_task_details', 'glob_files', 'grep_files', 'list_boards', 'list_milestones', 'list_tasks', 'read_file', 'read_knowledge', 'search_knowledge', 'stop_processes'])
    expect(p.neverTools).toEqual(expect.arrayContaining(['write_file', 'edit_file', 'web_fetch', 'web_search', 'bash']))
    expect(p.allowedBashPatterns).toEqual([])
  })

  it('keep a shell the agent had at Always, its Ask patterns refused, and drop every write and platform write', () => {
    const p = answeringPermissions({
      bypassed: false,
      allowedTools: [
        { name: 'read_file', state: 'always' }, { name: 'write_file', state: 'always' }, { name: 'bash', state: 'always' },
        { name: 'create_task', state: 'always' }, { name: 'remember', state: 'always' }, { name: 'list_tasks', state: 'ask' },
      ],
      allowedBashPatterns: [{ pattern: 'git push*', state: 'ask' }, { pattern: 'ls*', state: 'always' }],
      neverTools: [],
    })
    expect(p.allowedTools.slice(0, 3)).toEqual([{ name: 'read_file', state: 'always' }, { name: 'bash', state: 'always' }, { name: 'list_tasks', state: 'never' }])
    // The platform's other reads at Always, so nobody is asked to approve them; one the agent set to Never stays so.
    expect(p.allowedTools).toContainEqual({ name: 'get_task_details', state: 'always' })
    expect(p.allowedTools.filter(t => t.name === 'list_tasks')).toEqual([{ name: 'list_tasks', state: 'never' }])
    expect(p.allowedTools.map(t => t.name)).not.toEqual(expect.arrayContaining(['write_file', 'create_task', 'remember']))
    expect(p.allowedBashPatterns).toEqual([{ pattern: 'git push*', state: 'never' }, { pattern: 'ls*', state: 'always' }])
    expect(p.neverTools).not.toContain('bash')
  })
})

describe('the data path, for an answering run', () => {
  const names = Object.keys(operations)

  it('walks the registry it guards, so an emptied import does not pass it silently', () => {
    expect(names).toEqual(expect.arrayContaining(['create_task', 'remember', 'commit', 'run_workflow']))
  })

  it('lets through only the reviewed reads', () => {
    expect([...ANSWERING_PLATFORM_TOOLS].sort()).toEqual([...REVIEWED_READS].sort())
  })

  it.each(names.filter(n => !REVIEWED_READS.includes(n)))('refuses %s', name => {
    expect(() => refuseAnsweringCall(claims, name)).toThrow(/answer only reads/)
  })

  it('refuses everything for a claim it cannot read, and nothing for an ordinary run', () => {
    expect(() => refuseAnsweringCall({ answering: { conversationId: 'c1' } as never }, 'list_tasks')).toThrow()
    expect(() => refuseAnsweringCall({}, 'create_task')).not.toThrow()
    expect(() => refuseAnsweringCall(claims, 'list_tasks')).not.toThrow()
  })
})
