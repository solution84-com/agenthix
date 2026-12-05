/**
 * The places' list panels' operations (navigation, places.md §4, L13): `getPanelList`, `findInPlace` and
 * `recordOpen`, for the signed-in viewer. `getPanelList` with `limit: 3` is also the space and project switchers'
 * Recent: its first three, newest first, never a pinned one.
 */
import { HttpError } from 'wasp/server'
import type { FindInPlace, GetPanelList, RecordOpen } from 'wasp/server/operations'
import type { FindInPlaceArgs, FindInPlaceResult, PanelList, PanelListArgs, RecordOpenArgs } from '@agenthix/core'
import { BadListArgs, readFindCursor, readFindText, readItemId, readKind, readLimit, readRecentCursor } from './listCursor'
import { mayRecord, noteOpen, readFindInPlace, readPanelList } from './panelList'

type Ctx = { user?: { id: string } | null }

function viewerOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user.id
}

async function asked<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read()
  } catch (err) {
    if (err instanceof BadListArgs) throw new HttpError(400, err.message)
    throw err
  }
}

export const getPanelList: GetPanelList<PanelListArgs, PanelList> = async (args, context) => {
  const viewerId = viewerOf(context)
  return asked(() => readPanelList(viewerId, readKind(args?.kind), readRecentCursor(args?.cursor), readLimit(args?.limit)))
}

export const findInPlace: FindInPlace<FindInPlaceArgs, FindInPlaceResult> = async (args, context) => {
  const viewerId = viewerOf(context)
  return asked(() => readFindInPlace(viewerId, readKind(args?.kind), readFindText(args?.text), readFindCursor(args?.cursor), readLimit(args?.limit)))
}

/**
 * An item's own page was shown. One the viewer may not open is refused quietly: no row, and the same empty answer as
 * one recorded, so the call tells nobody whether it exists.
 */
export const recordOpen: RecordOpen<RecordOpenArgs, void> = async (args, context) => {
  const viewerId = viewerOf(context)
  await asked(async () => {
    const kind = readKind(args?.kind)
    const itemId = readItemId(args?.itemId)
    if (await mayRecord(viewerId, kind, itemId)) await noteOpen(viewerId, kind, itemId)
  })
}
