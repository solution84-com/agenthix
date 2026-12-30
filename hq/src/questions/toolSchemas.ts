/** The tools an agent outside Agenthix asks its person with (toolOps.ts). A run of a task has two of them in its own words (runToolSchemas.ts). */
import { z } from 'zod'
import type { ControlPlaneTool } from '../server/controlplane/toolSchemas'
import { RUN_QUESTION_TOOL_NAMES, WHY_WORDS } from './runToolSchemas'
import { ANSWER_MAX, OPTIONS_MAX, TITLE_MAX, WHY_MAX, REASON_MAX } from './questionArgs'

export const QUESTION_TOOLS: ControlPlaneTool[] = [
  {
    name: 'ask_question',
    area: 'tasks',
    description:
      'Ask a person something you need decided: it waits for them in Agenthix until they answer or dismiss it, so they can ' +
      'answer when they are not here. One question at a time, with your recommendation. The answer comes back with ' +
      "read_answers. Never ask for a password, a key or any other secret: everyone who works in the project can read the answer. " +
      'The reply says how this person likes to work and when they are around.',
    schema: {
      projectId: z.string().min(1).max(100).optional().describe("The project's id or key. Not needed with taskId"),
      taskId: z.string().min(1).max(100).optional().describe('The task it is about, by key or id: its page then lists the question too'),
      question: z.string().min(1).max(TITLE_MAX).describe('The question, in one line'),
      why: z.string().min(1).max(WHY_MAX).describe(WHY_WORDS),
      options: z.array(z.object({
        label: z.string().min(1).max(200), detail: z.string().max(1_000).optional().describe('What choosing it means'),
      })).max(OPTIONS_MAX).optional().describe('Two or more choices. Leave it out for an answer in their own words, which they can always give'),
      several: z.boolean().optional().describe('True when they may choose more than one of the options, as in "Which of these should I fix?". Otherwise they choose one'),
      recommended: z.array(z.number().int().min(1).max(OPTIONS_MAX)).max(OPTIONS_MAX).optional().describe('The option you recommend, counted from 1, as [2]: one, or with several, each one you would choose. Needed with options'),
      estimateMinutes: z.number().int().min(1).max(10_000).optional().describe('About how many minutes of their time the answer takes: the person sees it, so give it whenever you can'),
      neededBy: z.string().max(10).optional().describe('The day you need it by, as 2027-01-31, only if there is one'),
      holdsUpWork: z.boolean().optional().describe('True when work has stopped until they answer'),
      heldUpMinutes: z.number().int().min(1).max(100_000).optional().describe('About how many minutes of work wait for the answer, all of it together. A rough estimate will do: the person sees it, to choose what to answer first. Leave it out when none does. Needed when it holds up work'),
      askedAt: z.string().max(2_000).optional().describe('The web address of the conversation or session you ask from, if it has one'),
      forPerson: z.string().min(1).max(200).optional().describe('Whose answer you need, by their handle or id. Leave it out for the person this connection acts for'),
    },
  },
  {
    name: 'list_questions',
    area: 'tasks',
    description: 'The questions this connection asked that still wait for an answer, newest first.',
    schema: {
      projectId: z.string().min(1).max(100).optional().describe("Only this project's, by id or key"),
      state: z.enum(['open', 'all']).optional().describe('all: the settled ones too'),
    },
  },
  {
    name: 'read_answers',
    area: 'tasks',
    description:
      'The answers and dismissals this connection has not read yet, oldest first, and the questions sent back as someone ' +
      'else’s to answer (not_theirs). Look when you start or resume work. Reading ' +
      'one settles it: the person can no longer take it back. It isn’t listed here again: list_questions with state all ' +
      'gives its id, and ids here reads the answer again.',
    schema: { ids: z.array(z.string().min(1).max(64)).min(1).max(50).optional().describe('Only these questions, read before or not') },
  },
  {
    name: 'close_question',
    area: 'tasks',
    description:
      'Close a question the person you work for answered to you directly instead of in Agenthix, recording what they answered. ' +
      'One you asked somebody else can’t be closed: they answer it themselves, or you take it back with withdraw_question.',
    schema: {
      id: z.string().min(1).max(64).describe('The question (ask_question, list_questions)'),
      options: z.array(z.number().int().min(1).max(OPTIONS_MAX)).max(OPTIONS_MAX).optional().describe('What they chose, counted from 1, as [2], or [] when they chose none. Needed when the question has options; more than one only where it lets them'),
      answer: z.string().max(ANSWER_MAX).optional().describe('What they answered, in their words. Needed when they chose no option. Never a secret'),
    },
  },
  {
    name: 'withdraw_question',
    area: 'tasks',
    description:
      'Take back a question this connection asked that no longer needs an answer, such as one that settled itself. It leaves ' +
      'the person’s questions, and its Activity says it was withdrawn. One already answered can’t be: read it with ' +
      'read_answers. If the person you work for answered you directly, use close_question instead. To change an open question, such as the day ' +
      'you need it by, take it back and ask it again.',
    schema: {
      id: z.string().min(1).max(64).describe('The question (ask_question, list_questions)'),
      reason: z.string().max(REASON_MAX).optional().describe('Why it needs no answer any more, in one line: the person sees it. Never a secret'),
    },
  },
]

/** Those a run never has. */
export const CONNECTION_QUESTION_TOOLS = QUESTION_TOOLS.filter(t => !RUN_QUESTION_TOOL_NAMES.has(t.name))
