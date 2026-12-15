import { Navigate, useLocation, useParams } from 'react-router'
import { PlaceScreen } from '../../places/components/PlaceScreen'
import { PlaceMobileHeader } from '../../places/components/PlaceMobileHeader'
import { useProjectPlace } from '../place/useProjectPlace'
import { ProjectPlaceMissing } from '../place/ProjectPlaceMissing'
import { ProjectConversationsTab } from '../../conversations/components/ProjectConversationsTab'
import { SPACE_PATH } from '../../chat/chatPlacePaths'
import { oldTimelineAddress } from '../planning/paths'
import { taskLinkInTool } from './useTasksToolUrl'

/** A project (spec §6, §7): its sections, opening on Overview; its conversations are a section. */
export function ProjectConversationsPage() {
  const { key } = useParams<{ key: string }>()
  const { search } = useLocation()
  const { project, place, read } = useProjectPlace(key)
  if (!project || !place) return <ProjectPlaceMissing read={read} />
  // A task's link opens the task in the Tasks tool; only once the person can see the project, so one who can't gets
  // the project's usual "not found" and never the file's name.
  const inTool = taskLinkInTool(search)
  // Your space is shown as Chat; its old links lead there.
  if (project.personalSpace) return <Navigate to={`${SPACE_PATH}${inTool ?? search}`} replace />
  if (inTool) return <Navigate to={inTool} replace />
  const wasTimeline = oldTimelineAddress(search)
  if (wasTimeline) return <Navigate to={wasTimeline} replace />

  return (
    <PlaceScreen
      place={place}
      breadcrumbs={[place.breadcrumbs[0], { label: project.name }]}
      mobileHeader={<PlaceMobileHeader backHref={place.backHref} title={project.name} />}
      conversations={<ProjectConversationsTab place={place} project={project} />}
    />
  )
}
