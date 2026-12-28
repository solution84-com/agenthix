/** Settings → Working with you: the signed-in person's own two texts, and what agents are told. */
import { HttpError } from 'wasp/server'
import { readWorkingWithYou, writeWorkingWithYou, type WorkingWithYouView } from './store'
import type { WrittenFrom } from './words'

type Ctx = { user?: { id: string } | null }

export const getWorkingWithYou = async (_args: void, context: Ctx): Promise<WorkingWithYouView> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return readWorkingWithYou(context.user.id)
}

export const saveWorkingWithYou = async (args: WrittenFrom & { from?: WrittenFrom }, context: Ctx): Promise<WorkingWithYouView> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return writeWorkingWithYou(context.user.id, { aroundWhen: args?.aroundWhen, howToWork: args?.howToWork }, args?.from ?? {})
}
