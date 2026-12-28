/** The tools an agent outside Agenthix writes and reads a project's events with (toolOps.ts). A connection's alone: no run is offered them. */
import { z } from 'zod'
import type { ControlPlaneTool } from '../server/controlplane/toolSchemas'
import { EVENT_TITLE_MAX, LINK_MAX, REASON_MAX, SEARCH_MAX } from './eventArgs'

const PROJECT = z.string().min(1).max(100).describe("The project's id or key")

export const EVENT_TOOLS: ControlPlaneTool[] = [
  {
    name: 'record_event',
    area: 'tasks',
    description:
      "Add to a project's Events, where people look up what happened and who decided it. Record a decision, a release, an " +
      'incident or a change of plan that someone would look up in three months; never a single task, a run, a comment or a ' +
      'question. Milestones, sprints, people, agents and the lead are added by Agenthix. An event is never edited or removed: ' +
      'to correct one, add another that replaces it. Never put a secret in it: everyone who works in the project reads it.',
    schema: {
      projectId: PROJECT,
      kind: z.enum(['decision', 'release', 'incident', 'plan_change']),
      title: z.string().min(1).max(EVENT_TITLE_MAX).describe('What was decided or what happened, in one line that makes sense on its own'),
      reason: z.string().max(REASON_MAX).optional().describe('Why. Needed for a decision'),
      decidedBy: z.string().min(1).max(200).optional()
        .describe("Needed for a decision: 'person' when the person this connection acts for made it, 'me' when you did, or the handle of whoever did. Never name someone who didn't. With replaces, leave it out to keep who it was"),
      link: z.string().max(LINK_MAX).optional().describe('The web address of where it was decided or what it is about, if there is one'),
      replaces: z.string().min(1).max(64).optional().describe('The event this corrects, by its id (list_events)'),
    },
  },
  {
    name: 'list_events',
    area: 'tasks',
    description: "A project's events, newest first: its decisions with who made them and why, releases, incidents and changes of plan, and what Agenthix added. Look here before you decide something again.",
    schema: {
      projectId: PROJECT,
      decisionsOnly: z.boolean().optional(),
      search: z.string().max(SEARCH_MAX).optional().describe('Only those with these words, or that name this person or agent'),
      limit: z.number().int().min(1).max(200).optional().describe('50 unless you say'),
    },
  },
]
