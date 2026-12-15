/** What Milestones from offers, finds and says (roadmap.md RD5c): pure, over the projects and spaces the person sees. */
import type { PinRef, ProjectChoice } from '../../../../../shared/components/sidebar/projectChoices'
import { findProjects, projectGroups } from '../../../../../shared/components/sidebar/projectChoices'
import { groupBySpace, groupTitle, spaceOfProjects, type ProjectSpaceRow } from '../../../../screen/projectGroups'
import { FROM_UNSEEN, FROM_YOURS, SPACE_PREFIX } from '../../../paths'
import { projectLabel, type ListedProject } from '../../../roadmapProjects'

/** `value`: as the address and HQ's read name it. `beside`: a space's number of projects, or the space a project is in. */
export interface FromChoice { value: string; name: string; isSpace?: boolean; beside?: string }
export interface FromGroup { title: string; choices: FromChoice[] }

const UNSEEN: FromChoice = { value: FROM_UNSEEN, name: "Projects you can't see" }
const inThem = (n: number) => (n === 1 ? '1 project' : `${n} projects`)

export interface FromWorld {
  projects: readonly ListedProject[]
  spaces: readonly ProjectSpaceRow[]
  /** One project's roadmap: it, then those whose milestones its tasks are in. Null where every project is looked at. */
  only: { id: string; listed: readonly { id: string; key: string; name: string }[] } | null
}

/** Each space with a project of theirs to see in it, A to Z after Your space, and whether they are in one of its projects. */
function spacesOf({ projects, spaces }: FromWorld): (FromChoice & { yours: boolean; ids: string[] })[] {
  return groupBySpace(projects, spaceOfProjects(spaces)).flatMap((g) => {
    if (!g.space) return []
    const ids = [...g.mine, ...g.others, ...g.closed].map(p => p.id)
    return [{ value: g.space.kind === 'PERSON' ? FROM_YOURS : `${SPACE_PREFIX}${g.space.key}`, name: groupTitle(g.space), isSpace: true, beside: inThem(ids.length), yours: g.yours, ids }]
  })
}

/** Their projects as the finder has them. Your space's own is left to the space of that name while it is all there is in it. */
function projectsOf(world: FromWorld): (ProjectChoice & { choice: FromChoice })[] {
  const spaces = spacesOf(world), spaceOf = new Map(spaces.flatMap(s => s.ids.map(id => [id, s] as const)))
  return world.projects.flatMap((p) => {
    const space = spaceOf.get(p.id)
    if (p.personalSpace && space?.ids.length === 1) return []
    return [{ id: p.id, key: p.key, name: projectLabel(p), isMember: p.isMember, closedAt: p.closedAt, choice: { value: p.key, name: projectLabel(p), beside: space?.name } }]
  })
}

const holding = (text: string) => (c: FromChoice) => c.name.toLowerCase().includes(text.trim().toLowerCase())
const some = (groups: FromGroup[]) => groups.filter(g => g.choices.length > 0)

/**
 * The list under the box. Nothing typed: their spaces, and the projects they pinned or opened last; typed: every space and
 * project with it in its name. Those out of sight are one, at the end. One project's roadmap has few, so all of them.
 */
export function offeredFrom(world: FromWorld, text: string, pins: PinRef[], recentIds: readonly string[] | null): FromGroup[] {
  const has = holding(text), end = { title: '', choices: [UNSEEN].filter(has) }
  if (world.only) {
    const { id } = world.only, label = (p: { id: string; name: string }) => projectLabel(world.projects.find(x => x.id === p.id) ?? p)
    const all = world.only.listed.map((p): FromChoice => ({ value: p.key, name: p.id === id ? 'This project' : label(p) }))
    return some([{ title: '', choices: all.slice(0, 1).filter(has) }, { title: 'Other projects', choices: all.slice(1).filter(has) }, end])
  }
  const spaces = spacesOf(world), projects = projectsOf(world)
  if (text.trim()) return some([{ title: 'Spaces', choices: spaces.filter(has) }, { title: 'Projects', choices: findProjects(projects, text).map(p => p.choice) }, end])
  const { pinned, recent } = projectGroups(projects, pins, recentIds)
  return some([{ title: 'Your spaces', choices: spaces.filter(s => s.yours) }, { title: 'Pinned and recent projects', choices: [...pinned, ...recent].map(p => p.choice) }, end])
}

/** How many projects there are to choose from. */
export const howMany = (world: FromWorld) => (world.only ? world.only.listed.length : world.projects.length)

/** What is chosen, by name. One that is nobody's and one they can't see are said alike, as the address has it. */
export function chosenFrom(world: FromWorld, from: readonly string[]): FromChoice[] {
  const known = new Map([UNSEEN, ...spacesOf(world), ...world.projects.map((p): FromChoice => ({ value: p.key, name: p.id === world.only?.id ? 'This project' : projectLabel(p) }))].map(c => [c.value, c]))
  return from.map(value => known.get(value) ?? { value, name: value.startsWith(SPACE_PREFIX) ? value.slice(SPACE_PREFIX.length) : value, isSpace: value.startsWith(SPACE_PREFIX) })
}
