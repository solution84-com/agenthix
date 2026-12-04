import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../chat/ChatAgentsFact', () => ({ ChatAgentsFact: () => null }))
vi.mock('../../../sites/scheduled/SiteScheduleFact', () => ({ SiteScheduleFact: () => null }))

import { projectFacts } from '../projectPlaceFacts'

const project = (over: object = {}) => ({
  key: 'RDP', personalOwnerId: null, accessLevel: 'PRIVATE' as const, lead: null, executionSite: null, product: null,
  startsOn: null, finishesOn: null, ...over,
})
const dates = (p: object) => projectFacts(project(p), undefined, 'Finance').find(f => f.label === 'Dates')?.value

describe("a project's Dates fact (design review S4)", () => {
  it('says Ongoing with no dates while open, and Closed with its day once closed', () => {
    expect(dates({})).toBe('Ongoing')
    expect(dates({ closedAt: new Date(2026, 11, 4, 12) })).toBe('Closed 4 Dec 2026')
    expect(dates({ startsOn: '2027-02-01T00:00:00.000Z', closedAt: new Date(2026, 11, 4, 12) })).toBe('Closed 4 Dec 2026')
  })
})
