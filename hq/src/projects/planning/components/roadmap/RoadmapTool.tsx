import { useRoadmapProjects } from '../../useRoadmapProjects'
import { RoadmapView } from './RoadmapView'

/** A project's own Roadmap (RD1): its milestones, and those its tasks are in. */
export function RoadmapTool({ projectId }: { projectId: string }) {
  const { projects } = useRoadmapProjects()
  return <RoadmapView key={projectId} only={projectId} projects={projects ?? []} />
}
