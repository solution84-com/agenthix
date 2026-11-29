/**
 * What a tool's description lists of a place's workspaces, cut to the part the turn answers in (adr-0206; the unit's
 * collaboration spec, section 6): a main-conversation turn names a place it may hand work to, by key and name, but is
 * told the workspaces only of places every reader of its part can access.
 */
import { describe, expect, it } from 'vitest'
import { partFilterFrom, WHOLE } from '../../members/parts'
import { notInConversation } from '../../work/boundaries'
import { describeWorkerWorkspaces, describeWorkspaces } from '../../../branches/leadWorkspaces'
import { placesOfPart } from '../describedPlaces'

const access = new Map([['sam', new Set(['project:storefront', 'project:payments', 'person:sam'])], ['mia', new Set(['project:storefront', 'person:mia'])]])
const main = partFilterFrom(null, access, async () => access)
const samOnly = new Map([['sam', access.get('sam')!]])
const paymentsChannel = partFilterFrom('ch-pay', samOnly, async () => samOnly)
const places = [
  { key: 'personal', type: 'user' as const, id: 'sam', name: 'your space' },
  { key: 'SHOP', type: 'project' as const, id: 'storefront', name: 'Storefront' },
  { key: 'PAY', type: 'project' as const, id: 'payments', name: 'Payments' },
]
const workspacesOf: Record<string, string> = { personal: 'notes', SHOP: 'site-app', PAY: 'ledger-core' }
const withWorkspaces = (kept: typeof places) => kept.map(p => ({ key: p.key, workspaces: [{ id: `ws-${p.key}`, name: workspacesOf[p.key]!, git: true }] }))

describe('the places whose workspaces a description lists', () => {
  it('are, in the main conversation, only those every member can access', async () => {
    expect((await placesOfPart(places, main)).map(p => p.key)).toEqual(['SHOP'])
  })

  it("are, in a place's channel, those its readers can all access", async () => {
    expect((await placesOfPart(places, paymentsChannel)).map(p => p.key)).toEqual(['personal', 'SHOP', 'PAY'])
  })

  it('are all of them where nothing is cut', async () => {
    expect(await placesOfPart(places, WHOLE)).toEqual(places)
  })

  it('so neither start_work nor create_task names a workspace of Payments to the main conversation', async () => {
    const kept = withWorkspaces(await placesOfPart(places, main))
    for (const lines of [describeWorkerWorkspaces(kept), describeWorkspaces(kept)]) {
      const text = lines.join('\n')
      expect(text).toContain('site-app')
      expect(text).not.toContain('ledger-core')
      expect(text).not.toContain('notes')
    }
  })
})

describe('the refusal for a place the conversation does not hold', () => {
  it('names no way to add one: places are asked for, never added', () => {
    const words = notInConversation('Shop')
    expect(words).toBe("Shop isn't in this conversation, so no work can start there")
    expect(words).not.toMatch(/suggest_place|Add place/)
  })
})
