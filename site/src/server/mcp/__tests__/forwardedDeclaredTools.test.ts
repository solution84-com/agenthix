/**
 * The tools both apps build from a declaration in core. hq's tests check that each name in core's list has a schema on
 * its data path (toolSchemaCoverage.test.ts); this checks the list is exactly what the site forwards from declarations,
 * so a tool added on either side cannot leave the check behind.
 */
import { describe, it, expect } from 'vitest'
import { CONVERSATION_ONLY_TASK_TOOLS, RUN_FORWARDED_DECLARED_TOOL_NAMES, SERVED_TASK_TOOL_DECLARATIONS } from '@agenthix/core'
import { FORWARDED_TOOLS } from '../forwardedToolSchemas'
import { WORKFLOW_TOOL_NAME_SET } from '../forwardedWorkflowSchemas'
import { COMPUTER_TOOL_NAME_SET } from '../forwardedComputerSchemas'
import { FORWARDED_SKILL_TOOLS, FORWARDED_ATTACHMENT_TOOLS } from '../forwardedSkillSchemas'
import { CODE_TOOL_NAME_SET } from '../forwardedCodeSchemas'
import { APP_TOOL_NAME_SET } from '../forwardedAppSchemas'
import { TASK_TOOL_NAME_SET } from '../forwardedTaskSchemas'
import { ARTEFACT_TOOL_NAMES_FORWARDED } from '../forwardedArtefactSchemas'
import { COMMENT_TOOL_NAMES_FORWARDED } from '../forwardedCommentSchemas'

describe('the tools the site forwards from core declarations are core\'s list', () => {
  const fromDeclarations = [
    ...WORKFLOW_TOOL_NAME_SET, ...COMPUTER_TOOL_NAME_SET, ...CODE_TOOL_NAME_SET, ...APP_TOOL_NAME_SET, ...TASK_TOOL_NAME_SET,
    ...FORWARDED_SKILL_TOOLS.map(t => t.name), ...FORWARDED_ATTACHMENT_TOOLS.map(t => t.name),
    ...ARTEFACT_TOOL_NAMES_FORWARDED, ...COMMENT_TOOL_NAMES_FORWARDED,
  ]

  it('is the same set, each once', () => {
    expect([...fromDeclarations].sort()).toEqual([...RUN_FORWARDED_DECLARED_TOOL_NAMES].sort())
  })
  it('is all in FORWARDED_TOOLS', () => {
    const forwarded = new Set(FORWARDED_TOOLS.map(t => t.name))
    for (const name of RUN_FORWARDED_DECLARED_TOOL_NAMES) expect(forwarded.has(name), name).toBe(true)
  })
  it('leaves out only the conversation-only task tools', () => {
    expect(SERVED_TASK_TOOL_DECLARATIONS.filter(d => !TASK_TOOL_NAME_SET.has(d.name)).map(d => d.name).sort())
      .toEqual([...CONVERSATION_ONLY_TASK_TOOLS].sort())
  })
})
