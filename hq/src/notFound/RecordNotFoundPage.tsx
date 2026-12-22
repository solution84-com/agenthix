import { AppLayout } from '../shared/layouts/AppLayout'
import type { Breadcrumb } from '../shared/layouts/ScreenBar'
import { NOT_FOUND_CRUMB, NotFound } from './NotFound'
import { listedUnder, noRecord, type NotFoundWords, type RecordKind } from './notFoundWords'

/** A record's address with nothing at it for this person, as a page: where such records are listed, then "Not found". */
export function RecordNotFoundPage({ kind, name, trail, way }: {
  kind: RecordKind
  /** What the address calls it: a key or a handle. */
  name?: string
  /** The breadcrumb before "Not found", where it is not the kind's own list. */
  trail?: Breadcrumb[]
  /** The way on, where the record's own place is known and is nearer than the kind's list. */
  way?: NotFoundWords['way']
}) {
  return (
    <AppLayout breadcrumbs={[...(trail ?? [listedUnder(kind)]), NOT_FOUND_CRUMB]}>
      <NotFound words={{ ...noRecord(kind, name), ...(way && { way }) }} />
    </AppLayout>
  )
}
