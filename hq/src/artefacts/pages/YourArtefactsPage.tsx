import { getYourArtefacts, useQuery } from 'wasp/client/operations'
import { AppLayout } from '../../shared/layouts/AppLayout'
import type { YourArtefact } from '../yourArtefacts'
import { ArtefactsList, type ListedArtefact } from '../components/ArtefactsList'

const placeNameOf = (row: YourArtefact) => (row.place.kind === 'space' ? 'Your space' : row.place.name)

/**
 * Your artefacts (artefacts spec section 6, *Screens*): every artefact the person may see, in every place, grouped as a
 * project's Artefacts tool is and naming the place too.
 */
export function YourArtefactsPage() {
  const query = useQuery(getYourArtefacts)
  const rows: ListedArtefact[] | undefined = (query.data?.artefacts as YourArtefact[] | undefined)?.map(r => ({ ...r, placeName: placeNameOf(r) }))
  return (
    <AppLayout breadcrumbs={[{ label: 'Your artefacts' }]} title="Your artefacts" subtitle="What agents made to show you, in every place you can read.">
      <ArtefactsList query={query} rows={rows} empty="Nothing yet. When an agent shows you a page, a diagram or a document in a conversation, it is listed here." />
    </AppLayout>
  )
}
