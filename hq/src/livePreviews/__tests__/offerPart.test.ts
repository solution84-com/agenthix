/**
 * The live preview offer, held to its part's reach (the unit's collaboration spec, section 6): it reads the home
 * project's code workspaces and writes a card naming one, so from a part some reader of which cannot access that
 * project it is refused before it reads them, writes no card, and names none in its refusal.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../relays', () => ({ livePreviewsHaveAnAddress: () => true }))
vi.mock('../../conversations/coordinator/events', () => ({ conversationEvents: { message: vi.fn() } }))

import { createOfferLivePreviewTool } from '../offer'
import { OUTSIDE_PART, withinPlaces } from '../../conversations/placesRead'
import type { TurnCapability } from '../../conversations/contract'

const capability = {
  conversationId: 'c', turnId: 't', agentId: 'a', home: 'PROJECT', projectId: 'p', taskId: null, actingUserId: 'u',
  trigger: 'MESSAGE', role: 'MEMBER', permissions: { bypassed: false, allowedTools: [], allowedBashPatterns: [], neverTools: [] },
  expiresAt: Date.now() + 60_000,
} as unknown as TurnCapability

function tool() {
  const card = vi.fn(async () => {})
  const codeWorkspaces = vi.fn(async () => [{ id: 'ws-app', name: 'site-app', git: true }])
  const t = createOfferLivePreviewTool({ codeWorkspaces, branchOfTask: async () => null, liveAppsHaveAddress: () => true, featureOn: async () => true, card })
  return { t, card, codeWorkspaces }
}
const run = (t: ReturnType<typeof tool>['t'], args: unknown) => t.run(capability, args, { signal: new AbortController().signal })

describe('the live preview offer, from a part', () => {
  it("is refused before it reads the home project's workspaces where not every reader of the part can access it", async () => {
    const { t, card, codeWorkspaces } = tool()
    const ran = withinPlaces(new Set(['project:other']), () => run(t, { workspaceId: 'ws-nope', why: 'See it' }))
    await expect(ran).rejects.toThrow(OUTSIDE_PART)
    await ran.catch(e => expect(String(e)).not.toContain('site-app'))
    expect(codeWorkspaces).not.toHaveBeenCalled()
    expect(card).not.toHaveBeenCalled()
  })

  it('leaves its card where every reader can access the project', async () => {
    const { t, card } = tool()
    expect(await withinPlaces(new Set(['project:p']), () => run(t, { workspaceId: 'ws-app', why: 'See it' }))).toMatchObject({ status: 'done' })
    expect(card).toHaveBeenCalledTimes(1)
  })
})
