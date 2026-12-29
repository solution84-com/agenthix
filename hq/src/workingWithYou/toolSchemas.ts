/** The tools a person's own connection reads and changes their Working with you texts with (toolOps.ts). */
import { z } from 'zod'
import type { ControlPlaneTool } from '../server/controlplane/toolSchemas'
import { TEXT_MAX } from './words'

const SEEN = (text: string) => z.string().max(40).nullable().optional().describe(`The ${text}ChangedAt that read_working_with_you gave. Needed with ${text}, unless it was null`)

const NEVER_PRIVATE = 'Every agent that works with them is given it, so put nothing private in it'

export const WORKING_WITH_YOU_TOOLS: ControlPlaneTool[] = [
  {
    name: 'read_working_with_you',
    area: 'organisation',
    description: 'What the person this connection acts for says about when they are around and how to work with them, and when each last changed.',
    schema: {},
  },
  {
    name: 'write_working_with_you',
    area: 'organisation',
    description:
      'Change what the person says about when they are around or how to work with them, when they ask you to or tell you their ' +
      'plans changed. Each text replaces the one there. First read them with read_working_with_you, and give back when each ' +
      'changed. If the person changed it since, nothing is written: read again. Leave a text out to keep it.',
    schema: {
      aroundWhen: z.string().max(TEXT_MAX).optional().describe(`When they are around. Their organisation sees it. ${NEVER_PRIVATE}. Empty clears it`),
      aroundWhenChangedAt: SEEN('aroundWhen'),
      howToWork: z.string().max(TEXT_MAX).optional().describe(`How to work with them. ${NEVER_PRIVATE}. Empty clears it`),
      howToWorkChangedAt: SEEN('howToWork'),
    },
  },
]
