/**
 * The forwarded tools for milestones and the roadmap over them, split from
 * forwardedToolSchemas.ts on the file-size rule and spread into its
 * FORWARDED_TOOLS. hq's canonical copy is its `planningToolSchemas.ts`; the
 * drift test holds the two together. The sprint tools are built from core
 * (forwardedTaskSchemas.ts).
 */
import { z } from 'zod'
import type { ForwardedTool } from './forwardedToolSchemas'

export const FORWARDED_PLANNING_TOOLS: ForwardedTool[] = [
  {
    name: 'list_milestones',
    area: 'planning',
    description: "A project's milestones, each with its key, its date if it has one, whether it has been released, and the tasks put on it.",
    schema: { projectId: z.string().describe("The project's key (e.g. WAL) or id") },
  },
  {
    name: 'get_roadmap',
    area: 'planning',
    description: "The roadmap: each milestone not released yet, next first, with how many of its tasks are done and at risk, its epics and initiatives (each with the products it names), and how many tasks are in neither (list_milestones names those put on it); then operational work, due for none: how much is open and done, since when the oldest, and a few of it; then the epics and initiatives with no milestone. Of one project, or of every project the person sees. Narrowed to some products, it lists only the epics and initiatives that name one of them or a product under one; the totals stay the milestone's. Grouped by product, every project's is listed once under each product an epic or initiative names, then those that name none.",
    schema: {
      projectId: z.string().optional().describe("The project's key (e.g. WAL) or id. Left out: every project"),
      productIds: z.array(z.string()).max(50).optional().describe('Only epics and initiatives that name one of these products, by id (list_products lists them), or a product under one'),
      groupBy: z.enum(['date', 'product']).optional().describe('product: every project\'s, under each product. Default: date'),
    },
  },
  {
    name: 'create_milestone',
    area: 'planning',
    description: "Add a milestone to a project: a goal, with a date if it has one, that tasks of any type and any project are due for (set a task's with update_task).",
    schema: {
      projectId: z.string().describe("The project's key (e.g. WAL) or id"),
      name: z.string().describe('What it is, e.g. "Self-serve pricing live"'),
      date: z.string().optional().describe('Its date, YYYY-MM-DD'),
      description: z.string().optional().describe('What it means to reach it, in Markdown'),
    },
  },
  {
    name: 'update_milestone',
    area: 'planning',
    description: "Change a milestone's name, date or description, or release it or reopen it. Released, it takes no more tasks and changes only once reopened; its tasks stay as they are. Release one only when the person asks.",
    schema: {
      milestoneId: z.string().describe('The milestone, by key or id'),
      name: z.string().optional(),
      date: z.string().nullable().optional().describe('YYYY-MM-DD, or null for none'),
      description: z.string().nullable().optional().describe('In Markdown, or null for none'),
      released: z.boolean().optional().describe('true releases it, false reopens it'),
    },
  },
  {
    name: 'delete_milestone',
    area: 'planning',
    description: 'Delete a milestone. Its tasks stay, due for no milestone.',
    schema: { milestoneId: z.string().describe('The milestone, by key or id') },
  },
]
