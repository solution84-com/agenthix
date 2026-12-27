import type { Prisma } from '@prisma/client'
import { taskProjectsFilter } from './taskAccess'

/** Your tasks: those the person owns (Home and Questions spec, O14), in every project whose tasks they see. */
export const yourTasksFilter = (me: string): Prisma.TaskWhereInput => ({
  project: taskProjectsFilter(me), onBehalfOfUserId: me,
})
