import { describe, expect, it } from 'vitest'
import {
  ANSWERING_SESSION_TYPE, answeringMayCall, claimsAnswering, parseCapabilityAnswering, siteUnderstandsAnsweringRuns,
} from '../answeringRun.js'
import { runnerBoundaryMismatch } from '../capability.js'
import { SESSION_TYPES } from '../runtimeData.js'

describe('an answering run @SC-2294', () => {
  it('is a session type the site accepts', () => {
    expect(SESSION_TYPES).toContain(ANSWERING_SESSION_TYPE)
  })

  it('reads its claim only when well formed, and tells a malformed one from none', () => {
    expect(parseCapabilityAnswering({ conversationId: 'c', projectId: 'p' })).toEqual({ conversationId: 'c', projectId: 'p' })
    expect(parseCapabilityAnswering({ conversationId: 'c' })).toBeNull()
    expect(parseCapabilityAnswering('yes')).toBeNull()
    expect(claimsAnswering({ answering: 'yes' })).toBe(true)
    expect(claimsAnswering({})).toBe(false)
  })

  it('may call reading tools only: every kind of write, the web, memory and conversations are refused', () => {
    for (const ok of ['read_file', 'grep_files', 'glob_files', 'bash', 'get_task_details', 'read_knowledge']) expect(answeringMayCall(ok)).toBe(true)
    for (const no of [
      'write_file', 'edit_file', 'web_fetch', 'web_search', 'remember', 'recall', 'forget', 'commit', 'merge_into_main',
      'run_workflow', 'create_task', 'update_task', 'add_comment', 'artefact_new', 'comments_reply', 'write_knowledge',
      'set_result', 'ask_agent', 'attachment_copy', 'Task', 'NotebookEdit', 'use_tool', 'unknown_future_tool',
    ]) expect(answeringMayCall(no)).toBe(false)
  })

  it('runs only as a shared project, never as a person or in one person\'s project', () => {
    const base = { sessionType: 'answer', invokerUserId: 'mia' }
    expect(runnerBoundaryMismatch({ ...base, runner: { kind: 'project', projectId: 'p' }, storage: { ownerType: 'project', ownerId: 'p' } })).toBeNull()
    expect(runnerBoundaryMismatch({ ...base, runner: { kind: 'person', userId: 'mia' }, storage: { ownerType: 'project', ownerId: 'p' } })).not.toBeNull()
    expect(runnerBoundaryMismatch({ ...base, runner: { kind: 'person', userId: 'mia' }, storage: { ownerType: 'user', ownerId: 'mia' } })).not.toBeNull()
    expect(runnerBoundaryMismatch({ ...base, runner: { kind: 'project', projectId: 'p' }, storage: { ownerType: 'project', ownerId: 'p', personalOwnerId: 'mia' } })).not.toBeNull()
    expect(runnerBoundaryMismatch({ ...base, runner: { kind: 'project', projectId: 'q' }, storage: { ownerType: 'project', ownerId: 'p' } })).not.toBeNull()
  })

  it('goes only to a site that has stated 1.4 or later', () => {
    expect(siteUnderstandsAnsweringRuns('1.4')).toBe(true)
    expect(siteUnderstandsAnsweringRuns('1.12')).toBe(true)
    expect(siteUnderstandsAnsweringRuns('2.0')).toBe(true)
    expect(siteUnderstandsAnsweringRuns('1.3')).toBe(false)
    expect(siteUnderstandsAnsweringRuns(null)).toBe(false)
    expect(siteUnderstandsAnsweringRuns('x')).toBe(false)
  })
})
