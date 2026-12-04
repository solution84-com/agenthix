import type { GetPins } from 'wasp/server/operations'
import { HttpError } from 'wasp/server'
import { clientKnowsSpaceAccess } from '@agenthix/core'
import { statedClientVersion } from '../server/clientScope'
import { visiblePinnedItems } from './pinnedItems'
import type { PinnedItem } from './pinTypes'

/** A client that stated a version before 1.10 knows no spaces, so it is sent no space's pin. */
export const getPins: GetPins<void, PinnedItem[]> = async (_args, context) => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const pins = await visiblePinnedItems(context.user.id)
  return clientKnowsSpaceAccess(statedClientVersion()) ? pins : pins.filter((p) => p.kind !== 'SPACE')
}
