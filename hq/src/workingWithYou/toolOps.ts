/** Working with you, through the person's own connection: theirs alone to read whole and to change (Y2). */
import { asControlPlane } from '../server/controlplane/asControlPlane'
import { ControlPlaneError, type CallerContext } from '../server/controlplane/types'
import { readWorkingWithYou, writeWorkingWithYou } from './store'
import type { WrittenFrom } from './words'

type WriteArgs = { aroundWhen?: string; aroundWhenChangedAt?: string | null; howToWork?: string; howToWorkChangedAt?: string | null }

function personOf(ctx: CallerContext, tool: string): string {
  if (ctx.kind !== 'connection') throw new ControlPlaneError('forbidden', `${tool} is used through a person's own connection only`)
  return ctx.connection.userId
}

async function readOp(ctx: CallerContext) {
  return readWorkingWithYou(personOf(ctx, 'read_working_with_you'))
}

async function writeOp(ctx: CallerContext, args: WriteArgs) {
  const userId = personOf(ctx, 'write_working_with_you')
  if (args.aroundWhen === undefined && args.howToWork === undefined) throw new ControlPlaneError('invalid', 'Name aroundWhen or howToWork. Nothing was changed.')
  const now = await readWorkingWithYou(userId)
  const from: WrittenFrom = {}
  for (const text of ['aroundWhen', 'howToWork'] as const) {
    const asked = args[text]?.trim()
    if (asked === undefined) continue
    const seen = args[`${text}ChangedAt`] || null
    // Words that are there already were written by a try whose answer was lost.
    if (seen !== now[`${text}ChangedAt`] && asked !== (now[text] ?? '')) {
      throw new ControlPlaneError('conflict', `You have not read what ${text} says now. Read it with read_working_with_you, then write again with its ${text}ChangedAt. Nothing was changed.`)
    }
    from[text] = now[text]
  }
  return asControlPlane(() => writeWorkingWithYou(userId, { aroundWhen: args.aroundWhen, howToWork: args.howToWork }, from))
}

export const WORKING_WITH_YOU_TOOL_OPERATIONS = { read_working_with_you: readOp, write_working_with_you: writeOp }
