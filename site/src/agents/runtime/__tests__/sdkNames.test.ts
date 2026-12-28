import { describe, it, expect } from 'vitest'
import { buildSdkBuiltinTools, buildSdkDisallowedTools, BLACKLISTED_SDK_TOOLS, fromSdkToolName } from '../sdkNames'

describe('the built-in tools a Claude agent sees', () => {
  it('always include the harness\'s own to-do list and Skill', () => {
    expect(buildSdkBuiltinTools({ bypassed: false, neverTools: [], allowedTools: [] })).toEqual(['TodoWrite', 'Skill'])
    expect(buildSdkBuiltinTools({
      bypassed: false,
      neverTools: ['bash'],
      allowedTools: [{ name: 'read_file', state: 'ask' }, { name: 'bash', state: 'never' }],
    })).toEqual(['Read', 'TodoWrite', 'Skill'])
    expect(buildSdkBuiltinTools({ bypassed: true, neverTools: [], allowedTools: undefined })).toContain('TodoWrite')
    expect(buildSdkBuiltinTools({ bypassed: true, neverTools: [], allowedTools: undefined })).toContain('Skill')
  })

  it('keep a restricted agent\'s ask-state built-ins, which the gate decides, and leave out its never ones', () => {
    const restricted = {
      bypassed: false,
      neverTools: [],
      allowedTools: [
        { name: 'read_file', state: 'always' as const },
        { name: 'grep_files', state: 'ask' as const },
        { name: 'write_file', state: 'ask' as const },
        { name: 'bash', state: 'ask' as const },
        { name: 'web_fetch', state: 'never' as const },
      ],
    }
    expect(buildSdkBuiltinTools(restricted)).toEqual(['Read', 'Grep', 'Write', 'Bash', 'TodoWrite', 'Skill'])
  })

  it('keep Skill whatever the agent\'s permissions say: no permission is named for it', () => {
    const restricted = { bypassed: false, allowedTools: [{ name: 'skill', state: 'never' as const }, { name: 'Skill', state: 'ask' as const }] }
    expect(buildSdkBuiltinTools({ ...restricted, neverTools: ['skill', 'Skill'] })).toEqual(['TodoWrite', 'Skill'])
    expect(buildSdkBuiltinTools({ ...restricted, neverTools: [] })).toEqual(['TodoWrite', 'Skill'])
  })

  it('name Skill as skill, as OpenCode does, and nothing else of Claude\'s own', () => {
    expect(fromSdkToolName('Skill')).toBe('skill')
    expect(fromSdkToolName('TodoWrite')).toBeNull()
  })

  it('leave a bypassed agent\'s set whole', () => {
    expect(buildSdkBuiltinTools({ bypassed: true, neverTools: [], allowedTools: undefined })).toContain('Grep')
  })
})

describe('the tools a Claude run disallows', () => {
  const restricted = {
    neverTools: ['create_project'],
    allowedTools: [
      { name: 'fetch_my_queued_tasks', state: 'always' as const },
      { name: 'run_task', state: 'always' as const },
      { name: 'create_task', state: 'ask' as const },
      { name: 'create_project', state: 'never' as const },
    ],
  }

  it('are the meta tools and never-state platform tools, never the ask or always ones', () => {
    expect(buildSdkDisallowedTools(restricted)).toEqual([...BLACKLISTED_SDK_TOOLS, 'mcp__platform__create_project'])
  })
})