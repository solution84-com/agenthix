import type { GetPins } from 'wasp/server/operations'
import { HttpError } from 'wasp/server'
import { clientKnowsPinKind } from '@agenthix/core'
import { statedClientVersion } from '../server/clientScope'
import { visiblePinnedItems } from './pinnedItems'
import type { PinnedItem } from './pinTypes'

/** A client is sent no pin of a kind its stated version does not carry: no space's before 1.10, no task's before 1.11. */
export const getPins: GetPins<void, PinnedItem[]> = async (_args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const pins = await visiblePinnedItems(context.user.id)
  const version = statedClientVersion()
  return pins.filter((p) => clientKnowsPinKind(p.kind, version))
}
