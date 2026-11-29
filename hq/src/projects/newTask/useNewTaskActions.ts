import { useMemo } from 'react'
import {
  useAction, createTask, updateTaskPlan, setTaskSchedule, addTasksToSprint, setTaskFieldValue,
} from 'wasp/client/operations'
import type { NewTaskActions } from './createNewTask'
import { uploadIntoPlace } from '../../shared/files/streamUpload'

/** The operations making a task takes, as the server has them. */
export function useNewTaskActions(): NewTaskActions {
  const create = useAction(createTask)
  const plan = useAction(updateTaskPlan)
  const schedule = useAction(setTaskSchedule)
  const planSprint = useAction(addTasksToSprint)
  const setField = useAction(setTaskFieldValue)
  return useMemo(() => ({
    createTask: args => create(args as Parameters<typeof create>[0]),
    updateTaskPlan: args => plan(args),
    setTaskSchedule: args => schedule(args),
    addTasksToSprint: args => planSprint(args),
    setTaskFieldValue: args => setField(args),
    // Into the new task's own folder, where its runs work (adr-0204).
    uploadFile: (projectId, taskId, file) => uploadIntoPlace({ ownerType: 'project', ownerId: projectId, taskId, folder: '' }, file),
  }), [create, plan, schedule, planSprint, setField])
}
