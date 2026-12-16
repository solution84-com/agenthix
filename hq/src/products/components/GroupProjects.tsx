import { Link } from 'react-router'
import { useQuery, getProjects, getProjectCards } from 'wasp/client/operations'
import { ProjectCard } from '@agenthix/ui/projects'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { cardCounts } from '../../projects/screen/projectList'

type ProjectRow = {
  id: string; key: string; name: string; description: string | null
  programId: string | null; personalOwnerId: string | null; isMember: boolean
}

/** The projects filed under one program, as the Projects screen draws them. */
export function GroupProjects({ programId }: { programId: string }) {
  const query = useQuery(getProjects)
  const { data, isLoading } = query
  const read = useBackgroundRead(query, { what: 'The projects' })
  const { data: cards } = useQuery(getProjectCards)
  const lineOf = new Map((cards?.cards ?? []).map(c => [c.projectId, c]))
  const projects: ProjectRow[] = (data ?? []).filter(p => p.programId === programId)
  if (read.failedWithoutData) return read.nudge
  if (isLoading) return <p className="text-body text-text-muted">Loading…</p>
  if (projects.length === 0) return <p className="text-body text-text-muted">No project is filed here yet.</p>
  return (
    <>
    {read.nudge}
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {projects.map(project => (
        <ProjectCard
          key={project.id}
          as={Link}
          to={`/projects/${project.key}`}
          project={{
            id: project.id,
            name: project.name,
            description: project.description,
            counts: cardCounts(lineOf.get(project.id), project.isMember),
          }}
        />
      ))}
    </div>
    </>
  )
}
