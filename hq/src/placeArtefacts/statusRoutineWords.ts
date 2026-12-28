/** What the routine that writes a status update is made with. A person changes any of it on the routine's own page. */
import type { ArtefactOwner } from './holder'

export const STATUS_ROUTINE_TITLE = 'Status update'

/** 18:00, Monday to Friday, in the timezone of whoever turns it on. */
export const STATUS_ROUTINE_CRON = '0 18 * * 1-5'

export function statusInstructions(of: ArtefactOwner['kind']): string {
  const [whose, what, readers] = of === 'project'
    ? ["this project's status update", "the project's milestones, its tasks and what changed in them since the last update", 'the people who work in it']
    : ['my own status update, across my projects', 'my projects, their milestones, their tasks and what changed in them since the last update', 'me alone']
  return `Write ${whose}, for ${readers}.

1. Read the last one with \`read_status\`, and keep its design and its version.
2. Read ${what}.
3. Write the page: one HTML file, \`index.html\`, with its styles inside it and nothing loaded from elsewhere. It must read well on a phone and in dark mode.
4. Publish it with \`write_status\`, giving the version you read. If it changed since, read it again and start from that.

Say, in this order and in plain words:

- How it is going, in one or two sentences, with the answer first.
- What was finished since the last update, and what comes next.
- The risks, and what would help.
- Dates that moved, and why.
- What was learned, if anything.

Say only what you read, and say when something is a guess. Leave out what waits for a person's answer: that has its own place, and would go out of date here. If nothing has changed since the last update, leave the page as it is.
`
}
