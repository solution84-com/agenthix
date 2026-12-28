/**
 * A project's boards as the mobile app's client protocol reads them (`getProjectBoards`): answered from boards as
 * saved views (boardReads.ts). Reading is for who sees the project's tasks (taskAccess.ts).
 */
import { HttpError } from 'wasp/server'
import type { BoardSummary, ProjectBoardsArgs } from '@agenthix/core'
import { requireTasksReader } from './taskAccess'
import { readProjectBoards } from './boardReads'

type Ctx = { user?: { id: string } | null }

function userOf(context: Ctx): { id: string } {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user
}

export const getProjectBoards = async ({ projectId }: ProjectBoardsArgs, context: Ctx): Promise<BoardSummary[]> => {
  const user = userOf(context)
  const { seesWork, mayChooseOwner } = await requireTasksReader(projectId, user.id)
  return readProjectBoards(projectId, seesWork, mayChooseOwner)
}
