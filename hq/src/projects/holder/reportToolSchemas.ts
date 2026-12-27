/** The tool a connected agent says how its work goes with (report.ts). A connection's alone: Agenthix knows its own agents' runs. */
import { z } from 'zod'
import type { ControlPlaneTool } from '../../server/controlplane/toolSchemas'

export const WHERE_MAX = 100
export const LINK_MAX = 2_000
const STATES = ['running', 'needs_you', 'stopped'] as const
export type ReportWords = (typeof STATES)[number]

export const REPORT_TOOLS: ControlPlaneTool[] = [
  {
    name: 'report_work',
    area: 'tasks',
    description:
      'Say how your own work on a task goes, so that everyone who works in the project sees it: when you start, now and then ' +
      'while you work, when you need your person, and when you stop. On a task no agent has, it makes you its agent. It ' +
      'moves nothing: move the task yourself with update_task. Refused when another agent has the task.',
    schema: {
      taskId: z.string().min(1).max(100).describe('The task, by key or id'),
      state: z.enum(STATES).describe('needs_you: you can’t go on until your person does something'),
      where: z.string().max(WHERE_MAX).optional().describe('Where you run, in a few words: "Avery’s laptop". Never a path, an address or anything secret'),
      link: z.string().max(LINK_MAX).optional().describe('The web address where your session can be opened, if it has one'),
    },
  },
]
