import type { TimelineData, TimelineParentData, TimelineTaskData } from '@agenthix/ui/timeline'

/** Thursday 8 October 2026, the viewer's own noon. */
export const NOW = new Date(2026, 9, 8, 12, 0, 0)

let n = 0
export function task(over: Partial<TimelineTaskData> = {}): TimelineTaskData {
  n += 1
  return {
    id: `t${n}`, key: `WEB-${n}`, title: `Task ${n}`, laneId: 'b1', state: 'IN_PROGRESS', runState: 'RUN_NONE',
    needsYou: false, assignedAgent: null, parent: null, planStart: null, planFinish: null, startAt: null,
    ...over,
  }
}

export function epic(over: Partial<TimelineParentData> = {}): TimelineParentData {
  return { ...task(over), span: null, taskIds: [], ...over } as TimelineParentData
}

export function data(over: Partial<TimelineData> = {}): TimelineData {
  return {
    lanes: [{ id: 'b1', name: 'Task', kind: 'TASK', backlogCount: 3 }], sprints: [],
    tasks: [], parents: [], milestones: [],
    runs: { slices: [], unavailable: null, truncated: false },
    ...over,
  }
}
