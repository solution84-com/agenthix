/**
 * Which runs hold each working tree, and on which of the Site's machines (ADR-0242). Two machines writing one tree lose
 * commits, so a tree is held on one machine at a time: runs of the same work share it there, and a run whose container
 * is on another is refused. In memory, because one process starts every run of the Site.
 */
import { ReadableRunError } from '../../agents/runtime/readableRunError'

/** A machine of the Site by its name in the cluster; null where Docker runs the Site's containers, on its one machine. */
export type Machine = string | null

type Hold = { machine?: Machine; runs: Set<string>; placing?: { by: string; over: Promise<void>; end: () => void } }
const holds = new Map<string, Hold>()

/**
 * Takes the tree for the run, and gives the machine it is held on. Undefined: on none yet, so the run's own container
 * decides, and `placeTree` says where that is. A run that comes while another decides waits for it.
 */
export async function holdTree(treeId: string, runId: string): Promise<Machine | undefined> {
  for (;;) {
    let held = holds.get(treeId)
    if (!held) holds.set(treeId, held = { runs: new Set() })
    held.runs.add(runId)
    if (held.machine !== undefined) return held.machine
    if (!held.placing) {
      let end = () => {}
      const over = new Promise<void>(resolve => { end = resolve })
      held.placing = { by: runId, over, end }
      return undefined
    }
    await held.placing.over
  }
}

/** The run's container is on this machine. Refused when the tree is held on another. */
export function placeTree(treeId: string, runId: string, machine: Machine): void {
  const held = holds.get(treeId)
  if (!held?.runs.has(runId)) throw new Error(`Run ${runId} does not hold ${treeId}`)
  if (held.machine !== undefined && held.machine !== machine) {
    throw new ReadableRunError(
      'Another run of this work is using its working copy on another machine of this Site. ' +
      'Start this again when that run ends. Nothing was changed.',
    )
  }
  held.machine = machine
  endPlacing(held, runId)
}

function endPlacing(held: Hold, runId: string): void {
  if (held.placing?.by !== runId) return
  held.placing.end()
  delete held.placing
}

/** Gives the tree back once the run's work is safe. */
export function releaseTree(treeId: string, runId: string): void {
  const held = holds.get(treeId)
  if (!held) return
  held.runs.delete(runId)
  endPlacing(held, runId)
  if (!held.runs.size) holds.delete(treeId)
}

/** Where the tree is held now, or undefined when it is on no machine. */
export const heldOn = (treeId: string): Machine | undefined => holds.get(treeId)?.machine

export function resetTreeHolds(): void {
  holds.clear()
}
