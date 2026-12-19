/**
 * What waits for what on a roadmap, lifted to the cards the two ends are in (roadmap.md RD8a, RD8b). Pure, over the links
 * as they were read (`links.ts`). Each end is asked about by itself (access.md A14): with both in sight a link is drawn
 * and listed by its tasks; with one, the card that one is in has a number; with neither, nothing is said.
 */
import { isLive, type Links } from './links'
import type { PlanCard } from './planCards'
import type { SeenProject } from './planRead'
import { dueKeyOf, milestoneOf, operationalOf, OPERATIONAL, upward, type Plan, type PlanTask } from './progress'
import { cardsIn } from './sections'

type Named = { key: string; title: string }
/** One link, by its own two tasks, as a person made it. */
export type TaskLink = { waits: Named; on: Named }
/** The links between one card and another: the first few, and how many there are. */
export type LinksBetween = { links: TaskLink[]; count: number }
/** How many of them are listed; the rest are said as a number. */
export const LINKS_LISTED = 20

/**
 * Where something with no card here is, from a card that waits for it: `here`, on the same milestone (or, like it, on none)
 * and in no epic or initiative; `hidden`, a card of this part that the filters leave out; on `another` milestone; `operational`; or on
 * `none`. Only what is on another, operational or on none is from elsewhere, and has a dashed edge (RD8b).
 */
export type Where = 'here' | 'hidden' | 'another' | 'operational' | 'none'
/** What has no card in the part looked at: the card it is in where it is, or the task itself. `milestone`: the name of the one it is due for; null for none. */
type Away = { id: string; milestone: string | null; /** Where it is operational, so due for no milestone. */ operational?: true }
export type HeldUp = Away & Named
type WaitedFor = Away & { where: Where } & LinksBetween
/** The same, with everything a card shows of it. */
export type Elsewhere = PlanCard & WaitedFor

/** `W`: what it waits for elsewhere, by id as it is lifted, and as a card once that is read (`withCards`). */
export type CardFlow<W = Elsewhere> = {
  /** Cards beside it that it waits for, by id, each with the links that say so. */
  cards: ({ id: string } & LinksBetween)[]
  elsewhere: W[]
  /** How many tasks it waits for are in projects the reader can't see. */
  unseen: number
  /** What waits for it and has no card beside it, and how many more are out of sight. */
  holdsUp: HeldUp[]
  holdsUpUnseen: number
}
export type Lifted = ReadonlyMap<string, CardFlow<WaitedFor>>

/** The parts of a roadmap that are each drawn by themselves: every milestone, and each No milestone. `shown`: after the filters. */
export type FlowPart = { cards: readonly PlanTask[]; shown: ReadonlySet<string> }

type Gathering = { cards: Map<string, { id: string } & LinksBetween>; elsewhere: Map<string, WaitedFor>; unseen: Set<string>; holdsUp: Map<string, HeldUp>; holdsUpUnseen: Set<string> }

function nameOf(t: PlanTask, projects: ReadonlyMap<string, SeenProject>): Named {
  return { key: `${projects.get(t.projectId)!.key}-${t.number}`, title: t.title }
}

/** What stands for a task away from the card looked at: the card it is in among all the reader sees, but never one the first card is itself in. */
function standsFor(plan: Plan, projects: ReadonlyMap<string, SeenProject>): (t: PlanTask, from: string) => PlanTask {
  const asked = new Map<string, (id: string) => PlanTask | null>()
  return (t, from) => {
    let cardOf = asked.get(from)
    if (!cardOf) {
      const above = new Set(upward(plan, from).map(x => x.id))
      cardOf = cardsIn(plan, x => projects.has(x.projectId) && !above.has(x.id))
      asked.set(from, cardOf)
    }
    return cardOf(t.id) ?? t
  }
}

function metIn<T>(met: Map<string, T>, id: string, first: () => T): T {
  const there = met.get(id) ?? first()
  met.set(id, there)
  return there
}

/** `cardOfTask`: the card a task is in, of all those in `parts`, filtered out or not. */
export function liftLinks({ links, plan }: Links, parts: readonly FlowPart[], projects: ReadonlyMap<string, SeenProject>, cardOfTask: (t: PlanTask) => string | null): Lifted {
  const partOf = new Map(parts.flatMap(p => p.cards.map(c => [c.id, p] as const)))
  const out = new Map<string, Gathering>(parts.flatMap(p => [...p.shown].map(id => [id, { cards: new Map(), elsewhere: new Map(), unseen: new Set(), holdsUp: new Map(), holdsUpUnseen: new Set() }])))
  const standing = standsFor(plan, projects)
  const dueFor = (t: PlanTask) => milestoneOf(plan, t.id)?.milestone
  const operational = (t: PlanTask) => (operationalOf(plan, t.id) ? { operational: true as const } : {})
  const placed = (t: PlanTask, stands: PlanTask): HeldUp => ({ id: stands.id, ...nameOf(stands, projects), milestone: dueFor(t)?.name ?? null, ...operational(t) })
  /** `waits` is in the card `from`, so what that is due for is what the part is of. */
  const whereIs = (t: PlanTask, stands: PlanTask, waits: PlanTask, from: string): Where => {
    if (partOf.get(stands.id) && partOf.get(stands.id) === partOf.get(from)) return 'hidden'
    const due = dueKeyOf(plan, t.id)
    return due === dueKeyOf(plan, waits.id) ? 'here' : due === OPERATIONAL ? 'operational' : due ? 'another' : 'none'
  }
  for (const link of links) {
    const { waits, on } = link
    const seesWaits = projects.has(waits.projectId), seesOn = projects.has(on.projectId)
    const waitsCard = seesWaits ? cardOfTask(waits) : null, onCard = seesOn ? cardOfTask(on) : null
    const waiting = waitsCard === null ? undefined : out.get(waitsCard), holding = onCard === null ? undefined : out.get(onCard)
    if (!seesOn) waiting?.unseen.add(on.id)
    if (!seesWaits) holding?.holdsUpUnseen.add(waits.id)
    // Inside one card it is that card's own business.
    if (!seesWaits || !seesOn || !isLive(link) || (waitsCard !== null && waitsCard === onCard)) continue
    const say = (between: LinksBetween) => {
      if (++between.count <= LINKS_LISTED) between.links.push({ waits: nameOf(waits, projects), on: nameOf(on, projects) })
    }
    if (waiting && holding && partOf.get(waitsCard!) === partOf.get(onCard!)) {
      say(metIn(waiting.cards, onCard!, () => ({ id: onCard!, links: [], count: 0 })))
      continue
    }
    if (waiting) {
      const stands = standing(on, waitsCard!)
      say(metIn(waiting.elsewhere, stands.id, () => ({ id: stands.id, milestone: dueFor(on)?.name ?? null, ...operational(on), where: whereIs(on, stands, waits, waitsCard!), links: [], count: 0 })))
    }
    if (holding) {
      const stands = standing(waits, onCard!)
      metIn(holding.holdsUp, stands.id, () => placed(waits, stands))
    }
  }
  return new Map([...out].map(([id, g]) => [id, {
    cards: [...g.cards.values()], elsewhere: [...g.elsewhere.values()], unseen: g.unseen.size,
    holdsUp: [...g.holdsUp.values()], holdsUpUnseen: g.holdsUpUnseen.size,
  }]))
}

/** Everything the cards wait for that has none here, by id: what `withCards` is to be given. */
export const waitedForElsewhere = (lifted: Lifted): string[] => [...new Set([...lifted.values()].flatMap(f => f.elsewhere.map(e => e.id)))]

/** `cards`: those of `waitedForElsewhere`, read for the same reader; one deleted since it was lifted has none, and is left out. */
export const withCards = ({ elsewhere, ...flow }: CardFlow<WaitedFor>, cards: ReadonlyMap<string, PlanCard>): CardFlow =>
  ({ ...flow, elsewhere: elsewhere.flatMap((e) => { const card = cards.get(e.id); return card ? [{ ...card, ...e }] : [] }) })
