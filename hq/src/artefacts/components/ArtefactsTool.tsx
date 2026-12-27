import { getPlaceArtefacts, getProjectArtefacts, useQuery } from 'wasp/client/operations'
import type { ProjectArtefact } from '../operations'
import { ArtefactsList } from './ArtefactsList'
import { ProjectOwnArtefacts } from '../../placeArtefacts/components/ProjectOwnArtefacts'
import { PLACE_REFRESH_MS } from '../../placeArtefacts/words'

/**
 * A project's Artefacts tool (artefacts spec section 6, *Screens*): those the project keeps as its own, then the artefacts of the conversations homed in the
 * project that the person can read, its tasks' conversations included, grouped Today · This week · Older, each naming
 * its conversation. Files never lists them.
 */
export function ArtefactsTool({ projectId }: { projectId: string }) {
  const own = useQuery(getPlaceArtefacts, { projectId }, { refetchInterval: PLACE_REFRESH_MS })
  const query = useQuery(getProjectArtefacts, { projectId })
  const rows = query.data?.artefacts as ProjectArtefact[] | undefined
  return (
    <ArtefactsList
      query={query} rows={rows}
      heading={(
        <>
          <h2 className="text-h2 font-medium text-text-primary">Artefacts</h2>
          <ProjectOwnArtefacts query={own} />
          <h3 className="mb-2 mt-7 text-small font-medium text-text-primary">From conversations</h3>
        </>
      )}
      empty="Nothing yet. What agents show in this project's conversations is listed here."
    />
  )
}
