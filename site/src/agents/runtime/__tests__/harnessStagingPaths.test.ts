/**
 * Run staging is private to each conversation for the harness's own file tools: the gate refuses every path under
 * the run staging but the run's own conversation's staged skills and its own session's pinned memory file, which only
 * read-only tools may read, as written and as resolved, in both harnesses' policies. Commands are kept to the staged
 * skills by the launcher (pathsContainersCannotChange.container.test.ts).
 */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkHarnessPaths, type HarnessPathPolicy, type RealPathResolver } from '../harnessPathRule'
import { claudeHarnessPathPolicy } from '../sdkToolGate'
import { openCodeHarnessPathPolicy, setOpenCodeSkillsDir } from '../opencode/openCodeGate'
import { RUN_STAGING_CONTAINER_DIR, runStagingRoot } from '../harnessHomes'
import { forgetRunScratch } from '../../../server/artefacts/runScratch'
import type { RunContext } from '../types'

const STAGING = RUN_STAGING_CONTAINER_DIR
const CLAUDE_SKILLS = `${STAGING}/skills/skills-abc123/.claude`
const OPENCODE_SKILLS = `${STAGING}/skills/conversation-s1/skills`
const OWN_PINNED = `${STAGING}/pinned-memory/s1/pinned.md`
const OTHER_PINNED = `${STAGING}/pinned-memory/s2/pinned.md`
const identity: RealPathResolver = async p => p

let root: string
const saved = { root: process.env.SITE_ROOT, isolation: process.env.AGENT_CONTAINER_ISOLATION }
beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'staging-gate-')))
  process.env.SITE_ROOT = root
  process.env.AGENT_CONTAINER_ISOLATION = 'true'
  forgetRunScratch()
})
afterEach(async () => {
  setOpenCodeSkillsDir('s1', null)
  forgetRunScratch()
  for (const [k, v] of [['SITE_ROOT', saved.root], ['AGENT_CONTAINER_ISOLATION', saved.isolation]] as const) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  await fs.rm(root, { recursive: true, force: true })
})

const context = (over: Partial<RunContext> = {}) => ({
  runId: 'run1',
  sessionId: 's1',
  cwd: '/projects/p1/files',
  containerName: 'c1',
  claudeHome: { serverDir: '/site/homes/x/.claude', visibleDir: '/home/appuser/.claude' },
  runStaging: { serverDir: '/site/run-staging/x', visibleDir: STAGING },
  ...over,
}) as RunContext

type PolicyOf = (c: RunContext, resolve?: RealPathResolver) => HarnessPathPolicy
const claude: PolicyOf = (c, resolve = identity) =>
  claudeHarnessPathPolicy(c, { skillsDir: CLAUDE_SKILLS, resolveRealPath: resolve })
const openCode: PolicyOf = (c, resolve = identity) => {
  setOpenCodeSkillsDir(c.sessionId, c.sessionId === 's1' ? OPENCODE_SKILLS : null)
  return openCodeHarnessPathPolicy(c, { resolveRealPath: resolve })
}
const HARNESSES = [['Claude', claude, CLAUDE_SKILLS], ['OpenCode', openCode, OPENCODE_SKILLS]] as const

const allowed = async (policy: HarnessPathPolicy, tool: string, p: string) =>
  (await checkHarnessPaths(policy, tool, [p])) === null

describe.each(HARNESSES)("%s's file tools and the run staging", (_name, policyOf, ownSkills) => {
  it.each(['read_file', 'glob_files', 'grep_files'])("let %s read the conversation's own skills and pinned memory", async (tool) => {
    const policy = policyOf(context())
    expect(await allowed(policy, tool, `${ownSkills}/skills/report/SKILL.md`)).toBe(true)
    expect(await allowed(policy, tool, OWN_PINNED)).toBe(true)
  })

  it.each(['read_file', 'glob_files', 'grep_files'])("refuse %s another conversation's skills and another session's pinned memory", async (tool) => {
    const policy = policyOf(context())
    for (const p of [
      `${STAGING}/skills/conversation-s2/skills/report/SKILL.md`,
      `${STAGING}/skills/skills-other99/.claude/skills/report/SKILL.md`,
      OTHER_PINNED,
      `${STAGING}/pinned-memory/s2`,
      `${STAGING}/pinned-memory`,
      `${STAGING}/skills`,
      STAGING,
      `${ownSkills}/../../conversation-s2/skills`,
      `${STAGING}/pinned-memory/s1/../s2/pinned.md`,
    ]) {
      expect(await allowed(policy, tool, p), p).toBe(false)
    }
  })

  it.each(['write_file', 'edit_file'])('refuse %s anything in the run staging, its own included', async (tool) => {
    const policy = policyOf(context())
    expect(await allowed(policy, tool, OWN_PINNED)).toBe(false)
    expect(await allowed(policy, tool, `${ownSkills}/skills/report/SKILL.md`)).toBe(false)
  })

  it('refuse a search of a folder that holds the run staging, or a pattern over it', async () => {
    const policy = policyOf(context())
    expect(await allowed(policy, 'grep_files', '/run')).toBe(false)
    expect(await allowed(policy, 'glob_files', `${STAGING}/pinned-memory/*/pinned.md`)).toBe(false)
  })

  it("refuse a link, in the project or in the conversation's own skills, that leads to another conversation's staging", async () => {
    const resolve: RealPathResolver = async p =>
      p === '/projects/p1/files/memory.md' ? OTHER_PINNED
        : p === `${ownSkills}/skills/linked` ? `${STAGING}/skills/conversation-s2/skills/report`
          : p
    const policy = policyOf(context(), resolve)
    expect(await allowed(policy, 'read_file', '/projects/p1/files/memory.md')).toBe(false)
    expect(await allowed(policy, 'read_file', 'memory.md')).toBe(false)
    expect(await allowed(policy, 'grep_files', `${ownSkills}/skills/linked`)).toBe(false)
  })

  it("give the next conversation's turn its own pinned memory, not this one's", async () => {
    const next = policyOf(context({ runId: 'run2', sessionId: 's2' }))
    expect(await allowed(next, 'read_file', OTHER_PINNED)).toBe(true)
    expect(await allowed(next, 'read_file', OWN_PINNED)).toBe(false)
  })

  it('grant no pinned memory to a session id that is not one plain name', async () => {
    const policy = policyOf(context({ sessionId: '..' }))
    expect(await allowed(policy, 'read_file', `${STAGING}/pinned-memory/../pinned.md`)).toBe(false)
    expect(await allowed(policy, 'read_file', `${STAGING}/pinned.md`)).toBe(false)
  })

  it("keep a run on this machine out of every runner's run staging but its own", async () => {
    process.env.AGENT_CONTAINER_ISOLATION = 'false'
    const staging = path.join(runStagingRoot(), 'users', 'u1', 'personal')
    const policy = policyOf(context({ containerName: undefined, runStaging: { serverDir: staging, visibleDir: staging } }))
    expect(await allowed(policy, 'read_file', path.join(staging, 'pinned-memory', 's1', 'pinned.md'))).toBe(true)
    expect(await allowed(policy, 'read_file', path.join(staging, 'pinned-memory', 's2', 'pinned.md'))).toBe(false)
    expect(await allowed(policy, 'read_file', path.join(runStagingRoot(), 'users', 'u2', 'personal', 'pinned-memory', 's1', 'pinned.md'))).toBe(false)
  })
})
