/** What a roadmap says of a milestone, in words (roadmap.md RD2 to RD5, RD8): pure, over the server's answer. */
import { planDay } from './components/planDay'
import type { Elsewhere, HeldUp } from './flow'
import type { GroupKind } from './flowLayout'
import type { MilestoneNamed, RoadmapGroup, RoadmapSection } from './roadmapTypes'

export const dayWords = (day: string | Date | null | undefined) => (day ? planDay(day) : 'No date')
/** The day it was released where the reader is: a moment, where a plan's dates are days. */
export const releasedDay = (at: Date | string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** What stands for a milestone's key where its project is out of the reader's sight (RD3). */
export const ANOTHER_PROJECT = 'Another project'

/** "STRAT-14 · 14 Mar 2027 · Leadership": its project last, where what it stands under doesn't say it. */
export function sectionMeta(m: MilestoneNamed, saysProject: boolean): string {
  const when = m.releasedAt ? `Released ${releasedDay(m.releasedAt)}` : m.released ? 'Released' : dayWords(m.date)
  return [m.key ?? ANOTHER_PROJECT, when, ...(saysProject && m.project ? [m.project.name] : [])].join(' · ')
}

const sideWords = (side: { done: number; total: number } | null) => (side ? `${side.done} of ${side.total}` : 'none')
/** "this project 1 of 11, others 5 of 12" (RD3); nothing where every project is looked at. */
export const splitWords = ({ split }: Pick<RoadmapSection, 'split'>): string | undefined =>
  (split ? `this project ${sideWords(split.here)}, others ${sideWords(split.others)}` : undefined)

const some = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** "2 tasks you can't see". */
export const unseenTasksWords = (n: number) => `${some(n, 'task')} you can't see`
/** The last card of a milestone (RD4a). */
export const UNGROUPED = 'Ungrouped tasks'
/** "5 in no epic or initiative": by what they aren't grouped, which the name alone doesn't say. */
export const ungroupedWords = (n: number) => `${n} in no epic or initiative`
export const tasksWords = (n: number) => some(n, 'task')
/** "2 cards hidden by the filters" (RD5a). */
export const hiddenWords = (n: number) => `${some(n, 'card')} hidden by the filters`

/** What has no links in a flow, by what it is, whatever its project calls it (RD8c). */
export const NO_LINKS: Record<GroupKind, string> = { INITIATIVE: 'Initiatives', EPIC: 'Epics' }
export const noLinksWords = (n: number) => `${n} with no links`

/** What a milestone none of which the reader sees says; nothing where its cards say enough. */
export function nothingWords(s: { total: { total: number }; unseen: number }): string | undefined {
  if (s.total.total === 0) return 'Nothing in it yet.'
  return s.unseen === s.total.total ? "Everything in it is in projects you can't see." : undefined
}

/** Work done whatever the plan says: the third thing beside a milestone and none, by this name everywhere. */
export const OPERATIONAL_WORK = 'Operational'
export const OPERATIONAL_MEANS = 'Outside the plan, done as needed'
const DAY_MS = 86_400_000
/** "74 days", of how long something has been operational; "Today" within the first. */
export function ageWords(since: Date | string, now: Date): string {
  const days = Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / DAY_MS))
  return days === 0 ? 'Today' : some(days, 'day')
}
type LaneCount = { open: number; oldest: Date | string | null; done: number; rows: readonly unknown[] }
/** "38 open · oldest 74 days". */
export function laneWords({ open, oldest }: LaneCount, now: Date): string {
  if (open === 0) return 'Nothing open'
  const age = oldest && ageWords(oldest, now)
  return age && age !== 'Today' ? `${open} open · oldest ${age}` : `${open} open`
}
/** "Show all 38, and 212 done": what its page has that the rows don't; nothing where they are all of it. */
export function showAllWords({ open, done, rows }: LaneCount): string | undefined {
  if (open > rows.length) return `Show all ${open}${done > 0 ? `, and ${done} done` : ''}`
  return done > 0 ? `Show ${done} done` : undefined
}
/** What a group is called, where it isn't a project. */
/** A group's title, where it has one: its project's or product's name is said by its caller. */
export const groupTitle = (g: Pick<RoadmapGroup, 'kind' | 'product'>): string | undefined => g.product?.name ?? GROUP_TITLES[g.kind]
/** Whether its milestones name their project: where they are of more than one. */
export const groupSaysProject = (g: Pick<RoadmapGroup, 'kind'>): boolean => g.kind === 'all' || g.kind === 'others' || g.kind === 'product' || g.kind === 'noProduct'

export const GROUP_TITLES: Partial<Record<RoadmapGroup['kind'], string>> = {
  unseen: "Projects you can't see", own: 'This project’s milestones', others: 'Other projects’ milestones', operational: OPERATIONAL_WORK, none: 'No milestone', noProduct: 'No product',
}

export const HIDDEN = 'Hidden by the filters'
/** What a dashed edge means (RD8b, RD8e). */
export const FROM_ANOTHER = 'From another milestone'
/** "From another milestone: Instalments live", of what isn't on this one; nothing of what is. */
export const fromWords = ({ where, milestone }: Pick<Elsewhere, 'where' | 'milestone'>): string | undefined =>
  (where === 'another' ? `${FROM_ANOTHER}: ${milestone}` : where === 'operational' ? OPERATIONAL_WORK : where === 'none' ? 'On no milestone' : undefined)

/** What something is due for, beside its name. */
const dueWords = (e: HeldUp): string => e.milestone ?? (e.operational ? OPERATIONAL_WORK : 'No milestone')
/** "Holds up Pay in three in the app · Beta to staff": what has no card here and waits for this; several, by number. */
export function holdsUpWords({ holdsUp, holdsUpUnseen }: { holdsUp: readonly HeldUp[]; holdsUpUnseen: number }): string | undefined {
  if (holdsUp.length === 0 && holdsUpUnseen === 0) return undefined
  const unseen = holdsUpUnseen > 0 ? `${holdsUpUnseen} in ${holdsUpUnseen === 1 ? 'a project' : 'projects'} you can't see` : undefined
  const [first, ...more] = holdsUp
  if (!first) return `Holds up ${unseen}`
  const seen = more.length > 0 ? `${holdsUp.length} elsewhere` : `${first.title} · ${dueWords(first)}`
  return `Holds up ${seen}${unseen ? `, and ${unseen}` : ''}`
}
/** The same in full, each by name, for a tooltip. */
export const holdsUpInFull = ({ holdsUp }: { holdsUp: readonly HeldUp[] }) => holdsUp.map(e => `${e.key} ${e.title} (${dueWords(e)})`).join('\n')

/** One section's own key: one the person can't open has no id, and is there because a task of theirs is in it. */
export const sectionKey = (s: RoadmapSection, at: number): string => s.milestone.id ?? `unseen-${at}-${s.milestone.name}`
