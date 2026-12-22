import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { ARTEFACT_PROMPT_LINES, COMMENT_PROMPT_LINES } from '@agenthix/core'
import { AgentPromptBuilder } from '../AgentPromptBuilder'

const agent = { id: 'a1', name: 'Scout', handle: 'scout', role: 'researcher' }
const content = { instructions: '# Scout\n\nBe brief.', org: '---\nname: Acme\n---' }
let root: string
beforeEach(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), 'site-root-')); process.env.SITE_ROOT = root })
afterEach(async () => { await fs.rm(root, { recursive: true, force: true }) })

describe('what every run is told about artefacts and comments @SC-2243 @SC-2259', () => {
  it('is in a chat prompt and in a task prompt, each once and in their own section, after the rest', async () => {
    const chat = await new AgentPromptBuilder(agent, content).buildChatPrompt({})
    const task = await new AgentPromptBuilder(agent, content).buildTaskPrompt({
      projectId: 'p1', boardName: 'B', columns: '- todo', taskId: 't1', title: 'T', description: 'D', roadmapPath: '/r',
    })
    for (const { systemPrompt } of [chat, task]) {
      const sections = systemPrompt.split('\n\n---\n\n')
      expect(sections.filter(s => s === ARTEFACT_PROMPT_LINES)).toHaveLength(1)
      expect(sections.filter(s => s === COMMENT_PROMPT_LINES)).toHaveLength(1)
      expect(sections.slice(-2)).toEqual([ARTEFACT_PROMPT_LINES, COMMENT_PROMPT_LINES])
    }
  })
})
