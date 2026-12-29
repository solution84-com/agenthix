import { Nudge } from '@agenthix/ui/attention'

/** What anyone in the project reads while its files can't be reached (cluster spec section 5). */
export function filesAwayWords(name: string, machine?: string): string {
  return `${name}'s files can't be reached right now. Agenthix is trying to reach them. Runs that need them wait, and start by themselves once they can.${
    machine ? ` The machine that keeps them, ${machine}, isn't answering: see it in the Fleet Console, on its Site's page.` : ''}`
}

/** `machine` is sent to fleet admins alone. */
export function FilesAwayNotice({ name, away }: { name: string; away: { machine?: string } }) {
  return (
    <div className="shrink-0 border-b border-border-subtle px-4 py-2 lg:px-6">
      <Nudge place="meta">{filesAwayWords(name, away.machine)}</Nudge>
    </div>
  )
}
