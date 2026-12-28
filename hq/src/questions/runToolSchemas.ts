/**
 * What an Agenthix agent asks a person with while it runs a task (runToolOps.ts; Home and Questions spec, Q14): a connection's own two
 * tools (toolSchemas.ts) in a run's words, about its own task alone. Kept in step with the site's copy by hand (site
 * `forwardedQuestionSchemas.ts`; its drift test compares them).
 */
import { z } from 'zod'
import type { ControlPlaneTool } from '../server/controlplane/toolSchemas'

/** A question has no page of its own and acts on nothing: work that has a page is linked to. */
export const WHY_WORDS =
  'Why it matters, and what they need to know to decide, in Markdown. Where they should look at a page of Agenthix, link to it by ' +
  'its path, such as [SHOP-12](/tasks/SHOP-12) or [Plan the sprint](/projects/SHOP/sprints/<sprint id>/plan)'

export const RUN_QUESTION_TOOLS: ControlPlaneTool[] = [
  {
    name: 'ask_question',
    area: 'run',
    description:
      'Ask a person something you need decided or need to know to do the task you are running. One question at a time, with ' +
      'your recommendation, and only what you cannot find out or decide yourself. Then end your turn: the task waits, and a ' +
      'new run carries on with the answer. Never ask for a password, a key or any other secret: everyone who works in the ' +
      'project can read the answer.',
    schema: {
      question: z.string().min(1).max(300).describe('The question, in one line'),
      why: z.string().min(1).max(4_000).describe(WHY_WORDS),
      options: z.array(z.object({
        label: z.string().min(1).max(200), detail: z.string().max(1_000).optional().describe('What choosing it means'),
      })).max(6).optional().describe('Two or more choices. Leave it out for an answer in their own words, which they can always give'),
      several: z.boolean().optional().describe('True when they may choose more than one of the options, as in "Which of these should I fix?". Otherwise they choose one'),
      recommended: z.array(z.number().int().min(1).max(6)).max(6).optional().describe('The option you recommend, counted from 1, as [2]: one, or with several, each one you would choose. Needed with options'),
      estimateMinutes: z.number().int().min(1).max(10_000).optional().describe('About how many minutes of their time the answer takes: the person sees it, so give it whenever you can'),
      neededBy: z.string().max(10).optional().describe('The day you need it by, as 2027-01-31, only if there is one'),
      holdsUpWork: z.boolean().optional().describe("False when you can finish the task without the answer: the task then doesn't wait, and its next run is given it"),
      heldUpMinutes: z.number().int().min(1).max(100_000).optional().describe('About how many minutes of work wait for the answer, all of it together. A rough estimate will do: the person sees it, to choose what to answer first. Leave it out when none does. Needed unless holdsUpWork is false'),
      forPerson: z.string().min(1).max(200).optional().describe('Whose answer you need, by their handle or id. Leave it out for the person this run is for'),
      runId: z.string().optional().describe('Filled in by the site with the run this is called from; leave it out'),
    },
  },
  {
    name: 'read_answers',
    area: 'run',
    description:
      'What came of the questions runs of this task asked, where no run has been given it yet. A run that was waiting for an ' +
      'answer starts with it, so look only when one may have come while you work.',
    schema: {},
  },
]

export const RUN_QUESTION_TOOL_NAMES: ReadonlySet<string> = new Set(RUN_QUESTION_TOOLS.map(t => t.name))
