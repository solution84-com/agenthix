import { namesOr } from '../../spaces/components/spaceWords'

/**
 * Which spaces New project offers (spaces screens N14; spec S7, D1.15): the person's own space, for a personal
 * project, and the team spaces they administer. Never a team space they are only a member of, and never another
 * person's space, which no read ever gives them.
 */
export type SpaceRow = {
  id: string; key: string; name: string; kind: 'TEAM' | 'PERSON'; myRole: 'ADMIN' | 'MEMBER' | null
  admins?: readonly { name: string }[]
}

export type SpaceChoice = { id: string; key: string; name: string; personal: boolean }

export function newProjectSpaces(rows: readonly SpaceRow[]): SpaceChoice[] {
  const own = rows.filter(r => r.kind === 'PERSON').map(r => ({ id: r.id, key: r.key, name: 'Your space', personal: true }))
  const team = rows
    .filter(r => r.kind === 'TEAM' && r.myRole === 'ADMIN')
    .map(r => ({ id: r.id, key: r.key, name: r.name, personal: false }))
    .sort((a, b) => a.name.localeCompare(b.name))
  return [...team, ...own]
}

/**
 * The space the dialog starts on: opened from a space, that one, and none when the person no longer administers it
 * (`refusedFrom` says why), never another space chosen for them; opened from nowhere, their first team space, else
 * their own space.
 */
export function startingSpace(choices: readonly SpaceChoice[], from: string | undefined): SpaceChoice | undefined {
  if (from) return choices.find(c => c.id === from)
  return choices.find(c => !c.personal) ?? choices[0]
}

/**
 * Opened on, or chosen, a team space the person does not administer (they were made a member since it was drawn): the
 * space's name and the states table's refusal, the reason and whom to ask (spaces screens §6), as hq itself says it.
 * Null when no space is wanted (opened from nowhere, nothing chosen), or the one wanted is offered.
 */
export function refusedFrom(rows: readonly SpaceRow[], choices: readonly SpaceChoice[], from: string | undefined): { name: string; reason: string } | null {
  if (!from || choices.some(c => c.id === from)) return null
  const row = rows.find(r => r.id === from)
  if (!row) return { name: 'That space', reason: 'That space is not there any more. Choose a space for the project.' }
  const admins = row.admins ?? []
  const ask = admins.length > 0 ? `Ask ${namesOr(admins)}.` : 'Ask an organisation admin.'
  return { name: row.name, reason: `Only ${row.name}'s admins create its projects. ${ask}` }
}

/** What a member who administers no team space reads under the space: where to ask. */
export const NO_TEAM_SPACE =
  "You can make a project in Your space. A team space's projects are made by its admins: ask one to make it, or to make you an admin of the space."

/** "Name it for what it does: Finance operations, not Finance" (S25). */
export function nameHint(choice: SpaceChoice | undefined): string {
  if (!choice || choice.personal) return 'Name it for what it does.'
  return `Name it for what it does: ${choice.name} operations, not ${choice.name}.`
}
