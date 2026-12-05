import { useRecordOpen } from '../../navigation/useRecordOpen'

/**
 * Records a project's open in HQ once its page has read it for the viewer (navigation, places.md L13), so Recent only
 * ever holds projects the server showed them. Your space's own project has its own place and is never recent.
 */
export function useRecordProjectOpen(project: { id: string; personalSpace?: boolean } | undefined) {
  useRecordOpen('PROJECT', project && !project.personalSpace ? project.id : undefined)
}

/** Your space's Workroom is its Runs (the Workrooms panel opens it there), so showing Runs records that open. */
export function RecordWorkroomOpen({ projectId }: { projectId: string }) {
  useRecordOpen('WORKROOM', projectId)
  return null
}
