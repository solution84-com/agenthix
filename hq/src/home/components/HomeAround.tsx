import { Link } from 'react-router'
import { getWorkingWithYou, useQuery } from 'wasp/client/operations'
import { FOCUS_RING } from '@agenthix/ui/primitives'

/** When the person says they are around, as agents are told it, with the way to change it (H16). Nothing until it is read. */
export function HomeAround() {
  const { data } = useQuery(getWorkingWithYou)
  if (!data) return null
  const link = `rounded text-link hover:underline ${FOCUS_RING}`
  return (
    <p className="mt-1 text-small text-text-muted wrap-anywhere">
      {data.aroundWhen
        ? <>You’re around: {data.aroundWhen} <Link to="/settings/working-with-you" className={link}>Change</Link></>
        : <Link to="/settings/working-with-you" className={link}>Say when you’re around</Link>}
    </p>
  )
}
