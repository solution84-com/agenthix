import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkflowRunInstruction } from '@agenthix/core'

const site = vi.hoisted(() => ({ spokenBy: vi.fn(), request: vi.fn() }))
vi.mock('../../sites/channel', () => ({ siteChannelRegistry: site, ChannelRequestFailed: class extends Error {} }))

import { runSiteCalls } from '../runsSite'

const instruction = (environment?: string) => ({ definition: { ...(environment ? { environment } : {}) } }) as WorkflowRunInstruction

beforeEach(() => { vi.clearAllMocks(); site.request.mockResolvedValue({ accepted: true }) })

describe('a run on a site from before there were environments', () => {
  it('is never sent a workflow that names one: no secret leaves hq, and the words say what to do', async () => {
    site.spokenBy.mockReturnValue({ major: 1, minor: 6 })
    expect(await runSiteCalls.run('s1', instruction('Production'))).toMatchObject({ sent: 'refused', message: expect.stringMatching(/Upgrade the site.*Nothing was changed\.$/) })
    expect(site.request).not.toHaveBeenCalled()
  })

  it('still runs a workflow that names none', async () => {
    site.spokenBy.mockReturnValue({ major: 1, minor: 6 })
    expect(await runSiteCalls.run('s1', instruction())).toEqual({ sent: 'accepted' })
  })

  it('sends it to a site that knows environments', async () => {
    site.spokenBy.mockReturnValue({ major: 1, minor: 7 })
    expect(await runSiteCalls.run('s1', instruction('Production'))).toEqual({ sent: 'accepted' })
  })
})
