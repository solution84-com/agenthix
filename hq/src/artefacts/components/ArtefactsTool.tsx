import { getProjectArtefacts, useQuery } from 'wasp/client/operations'
import type { ProjectArtefact } from '../operations'
import { ArtefactsList } from './ArtefactsList'

/**
 * A project's Artefacts tool (artefacts spec section 6, *Screens*): the artefacts of the conversations homed in the
 * project that the person can read, its tasks' conversations included, grouped Today · This week · Older, each naming
 * its conversation. Files never lists them.
 */
export function ArtefactsTool({ projectId }: { projectId: string }) {
  const query = useQuery(getProjectArtefacts, { projectId })
  const rows = query.data?.artefacts as ProjectArtefact[] | undefined
  return (
    <ArtefactsList
      query={query} rows={rows}
      heading={<h2 className="text-h2 font-medium text-text-primary">Artefacts</h2>}
      empty="Nothing yet. What agents show in this project's conversations is listed here."
    />
  )
}
