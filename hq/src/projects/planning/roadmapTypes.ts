/** What the roadmap's read answers (roadmap.md, part 1). Nothing in it is of the work, and nothing of a project the reader can't see but what access.md A14 lists. */
import type { CardFlow } from './flow'
import type { OperationalLane } from './operationalLane'
import type { PlanCard, ProductRef } from './planCards'
import type { SeenProject } from './planRead'
import type { MilestoneTotal, Split } from './progress'
import type { RoadmapOptions } from './roadmapFilter'
import type { Days, RowDates } from './rowDates'

/** A milestone as a list or a card names it. Where the reader sees its project, all but `address`; else that and the first three (access.md A14). */
export type MilestoneNamed = {
  name: string
  /** `YYYY-MM-DD`. */
  date: string | null
  released: boolean
  /** Where it is opened by someone who can't see its project: it names nothing (`milestoneAddress.ts`). */
  address?: string
  id?: string
  key?: string
  project?: SeenProject
  releasedAt?: Date | null
}

export type RoadmapCard = PlanCard & {
  /** Whether the milestone is its own; else it takes it from what it is under, and taking its own off changes nothing. */
  ownMilestone: boolean
  /** What waits for what, for Flow; left out of the cards' read. */
  flow?: CardFlow
  /** When it is, for Timeline; left out of the others' reads. */
  dates?: RowDates
}

/** Cards, and how many more the filters leave out. */
export type ShownCards = { cards: RoadmapCard[]; hidden: number }
/**
 * What has no milestone. `ungrouped`: the tasks in none of its cards (RD4a). `total`: those, the cards and what is beneath the cards
 * with none either; like a milestone's, no filter of cards changes either (RD5).
 */
export type NoneShown = ShownCards & { ungrouped: MilestoneTotal; total: MilestoneTotal }

export type RoadmapSection = ShownCards & {
  milestone: MilestoneNamed
  /** The same for everyone who is told of it, whatever is filtered (RD5). */
  total: MilestoneTotal
  /** The total as the one project looked at reads it; null where every project is. */
  split: Split | null
  /** How many of the total are in projects the reader can't see. */
  unseen: number
  /** The tasks looked at that are no card and in none, drawn as one (RD4a); no filter changes it. */
  ungrouped: MilestoneTotal
}

/**
 * The parts a roadmap is drawn in, in order. Every project's, by project: one for each `project`, then `unseen`, the
 * milestones of those the reader can't see; by date: `all`; by product: one for each `product` a card names, as the trees
 * draw them, then `noProduct`. One project's: its `own` milestones, the `others` its tasks are in, what is `operational`, then `none`. By product, `operational` is every project's, last.
 */
export type RoadmapGroup = {
  kind: 'project' | 'unseen' | 'all' | 'own' | 'others' | 'operational' | 'none' | 'product' | 'noProduct'
  project?: SeenProject
  product?: ProductRef
  sections: RoadmapSection[]
  /** The cards with no milestone; null where the group has none, whatever the filters. */
  none: NoneShown | null
  /** The operational work of the projects the group is of; left out where there has never been any, or the group isn't of projects. */
  operational?: OperationalLane
}

export type Roadmap = {
  groups: RoadmapGroup[]
  /** For Timeline: the days of everything on it the reader is told of. */
  covers?: Days | null
  /** How many have been released, of those chosen: `getReleasedMilestones` reads them a page at a time. */
  released: number
  options: RoadmapOptions & {
    /** In one project's roadmap, it and the projects whose milestones its tasks are in; null where every project is looked at. */
    from: SeenProject[] | null
  }
}
