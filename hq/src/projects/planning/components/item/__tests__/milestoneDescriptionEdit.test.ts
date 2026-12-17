import { describe, expect, it, vi } from 'vitest'
vi.mock('wasp/client/operations', () => ({ getMilestoneActivity: 'getMilestoneActivity', getTaskActivity: 'getTaskActivity', useQuery: vi.fn() }))
import { milestoneDescriptionEdit } from '../useMilestoneDescriptionEdit'

const row = (kind: string, name: string, at: string, fields?: string[]) =>
  ({ id: at, kind, by: 'person', name, task: null, tasks: 0, detail: fields ? { fields } : {}, createdAt: new Date(at) }) as never

describe("a milestone's description header @SC-2522", () => {
  it('names the newest edit of the description', () => {
    expect(milestoneDescriptionEdit([row('EDITED', 'Ada', '2026-12-03', ['date']), row('EDITED', 'You', '2026-12-02', ['description']), row('CREATED', 'Bo', '2026-12-01')]))
      .toEqual({ at: new Date('2026-12-02'), by: 'You', how: 'edited' })
  })
  it('with no edit of it, says who made the milestone: written', () => {
    expect(milestoneDescriptionEdit([row('EDITED', 'Ada', '2026-12-03', ['name']), row('CREATED', 'Bo', '2026-12-01')]))
      .toEqual({ at: new Date('2026-12-01'), by: 'Bo', how: 'written' })
  })
  it('says nothing when the page read holds neither', () => {
    expect(milestoneDescriptionEdit([row('TASK_ADDED', 'Ada', '2026-12-03')])).toBeNull()
    expect(milestoneDescriptionEdit(undefined)).toBeNull()
  })
})
