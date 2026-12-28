/** Working with you, through the person's own connection: theirs alone to read whole and to change (Y2). */
import { asControlPlane } from '../server/controlplane/asControlPlane'
import { ControlPlaneError, type CallerContext } from '../server/controlplane/types'
import { readWorkingWithYou, writeWorkingWithYou } from './store'

function personOf(ctx: CallerContext, tool: string): string {
  if (ctx.kind !== 'connection') throw new ControlPlaneError('forbidden', `${tool} is used through a person's own connection only`)
  return ctx.connection.userId
}

async function readOp(ctx: CallerContext) {
  return readWorkingWithYou(personOf(ctx, 'read_working_with_you'))
}

async function writeOp(ctx: CallerContext, args: { aroundWhen?: string; howToWork?: string }) {
  const userId = personOf(ctx, 'write_working_with_you')
  if (args.aroundWhen === undefined && args.howToWork === undefined) throw new ControlPlaneError('invalid', 'Name aroundWhen or howToWork. Nothing was changed.')
  return asControlPlane(() => writeWorkingWithYou(userId, args))
}

export const WORKING_WITH_YOU_TOOL_OPERATIONS = { read_working_with_you: readOp, write_working_with_you: writeOp }
