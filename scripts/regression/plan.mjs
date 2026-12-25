// What a run will do, before it starts: which steps, in what order, and whether its budget has room for each of them.
import { execFileSync } from 'node:child_process'
import { testImage } from '../images/tag.mjs'
import { previewFlagsIn } from '../preview-flags.mjs'
import { readChanges } from './changes.mjs'
import { ROOT } from './stack.mjs'
import { GROUPS, fullSelection, planSteps, selectionFromAffected } from './steps.mjs'
import { longestFirst, neverFit, slotRange } from './schedule.mjs'

/** The image parts whose kept image (scripts/images/tag.mjs) is missing or was built from other content. */
function staleImageParts() {
  const keys = JSON.parse(execFileSync('node', ['scripts/images/keys.mjs', '--worktree', '--json'], { cwd: ROOT, encoding: 'utf8' }))
  const label = (part) => {
    try {
      return execFileSync('docker', ['image', 'inspect', '-f', '{{index .Config.Labels "content-key"}}', testImage(part)],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    } catch {
      return ''
    }
  }
  return Object.keys(keys).filter((part) => label(part) !== keys[part])
}

/** The steps' selection, and the image parts this run will build (the image start test builds only those). */
function selection(o) {
  const changes = readChanges({ root: ROOT, base: o.base, asked: o.upgradeTest })
  const stale = staleImageParts()
  if (o.full) return { sel: fullSelection({ changes, previewPass: previewFlagsIn().length > 0 }), stale }
  const result = JSON.parse(execFileSync('node', ['scripts/affected.mjs', o.base, '--json'], { cwd: ROOT, encoding: 'utf8' }))
  return { sel: selectionFromAffected(result, { staleImageParts: stale, changes }), stale }
}

/** The run's steps, with the selection they come from and the image parts it will build. `deps` as main() takes it. */
export function chosenSteps(o, deps, logs) {
  const { sel, stale } = deps.steps ? { sel: null, stale: deps.staleImageParts ?? [] } : selection(o)
  let steps = deps.steps ?? planSteps(sel, { logs })
  if (o.only) steps = steps.filter((s) => o.only.has(s.group) || o.only.has(s.id) || (o.prepare && s.group === 'prepare'))
  if (!o.prepare) steps = steps.filter((s) => s.group !== 'prepare')
  return { sel, stale, steps }
}

export function printPlan(o, steps, est, slots, cores, weight) {
  if (o.mode === 'shared') {
    for (const g of GROUPS) {
      const ids = steps.filter((s) => s.group === g).map((s) => s.id)
      if (ids.length) console.log(`  ${g}: ${ids.join(', ')}`)
    }
    return
  }
  const prepare = steps.filter((s) => s.group === 'prepare')
  if (prepare.length) console.log(`  first, one after another: ${prepare.map((s) => s.id).join(', ')}`)
  console.log(`  then longest first, within ${slots} slots (a step's slots times its measured weight) while the load is under ${cores}`)
  console.log(`  (a one-slot step up to ${cores * 1.5}) and memory above ${o.minFree}% free,`)
  console.log(`  keeping one slot free for a light command beside it, and giving light commands the slots it cannot use (1 to ${o.lightMax}; none under 30% free memory):`)
  for (const [i, s] of longestFirst(steps.filter((x) => x.group !== 'prepare'), est).entries()) {
    const { min, max } = slotRange(s)
    const slots = min === max ? `${min} slot${min > 1 ? 's' : ''}` : `${min}–${max} slots`
    const sized = s.workers ? ` (${s.stackSlots ? `${s.stackSlots} for its stack, ` : ''}${s.workers[0]}–${s.workers[1]} workers${s.dbWorkers ? ', a test database each' : ''})` : ''
    const w = weight.get(s.id) ?? 1
    console.log(`  ${String(i + 1).padStart(3)}. ${s.id.padEnd(22)} ${s.group.padEnd(12)} ~${String(est.get(s.id)).padStart(4)} s  ${slots}${w > 1 ? ` x${w}` : ''}${sized}${s.lane ? `  after the ${s.lane} steps before it` : ''}`)
  }
}

/** Why a close-out run cannot be done within `slots`, or null: a step the budget never has room for would wait for ever. */
export function tooFewSlots(o, steps, slots, weight) {
  if (o.mode === 'shared') return null
  const tooBig = neverFit(steps.filter((s) => s.group !== 'prepare'), slots, weight)
  if (!tooBig.length) return null
  return `regression: ${slots} slot(s) are too few for ${tooBig.map((s) => `${s.id} (${s.needs})`).join(', ')}. Nothing was started. `
    + `Give --slots ${Math.max(...tooBig.map((s) => s.needs))} or more, or use --mode shared, which needs none.`
}
