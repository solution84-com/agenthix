import { Navigate, useParams } from 'react-router'
import { useQuery, getRoutine } from 'wasp/client/operations'
import type { RoutineDetail } from '../../shared/routineTypes'
import { routineHref } from '../../projects/routines/routineAddresses'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { AppLayout } from '../../shared/layouts/AppLayout'
import { RecordNotFoundPage } from '../../notFound/RecordNotFoundPage'
import { listedUnder, saysNotFound } from '../../notFound/notFoundWords'

/**
 * A routine's own address, for links (a notification's among them): it opens the routine's page in the Routines of
 * its project, or of the person's own space.
 */
export function RoutinePage() {
  const { routineId } = useParams<{ routineId: string }>()
  const query = useQuery(getRoutine, routineId ? { routineId } : undefined, { enabled: !!routineId })
  const read = useBackgroundRead(query, { what: 'The routine' })
  const { data } = query
  const routine = data as RoutineDetail | undefined
  if (!routine && saysNotFound(query.error)) return <RecordNotFoundPage kind="routine" />
  if (read.failedWithoutData) return <AppLayout breadcrumbs={[listedUnder('routine')]}>{read.nudge}</AppLayout>
  if (!routine) return <p className="px-6 py-6 text-body text-text-muted">Loading…</p>
  return <Navigate to={routineHref({ key: routine.isPersonal ? null : routine.projectKey }, routine.id)} replace />
}
