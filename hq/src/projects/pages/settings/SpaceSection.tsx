import { useState } from 'react'
import { Link } from 'react-router'
import { Button, FOCUS_RING } from '@agenthix/ui/primitives'
import { Part } from './Part'
import { MoveProjectDialog } from '../../screen/MoveProjectDialog'
import { spaceHref, spaceName } from '../../../shared/components/sidebar/spaceNav'
import type { ProjectSpaceRef } from '../../screen/useProjectSpace'
import type { SettingsProject } from './types'

/**
 * The space a project is in (spaces screens N20), opening that space; and for an org admin, *Move to another
 * space…* (S20), between team spaces only, so never offered for a personal project.
 */
export function SpaceSection({ project, space, failed, onRetry, mayMove }: {
  project: SettingsProject
  space: ProjectSpaceRef | null | undefined
  failed: boolean
  onRetry: () => void
  mayMove: boolean
}) {
  const [moving, setMoving] = useState(false)
  const name = space === undefined
    ? (failed ? <span role="status" className="text-small text-text-muted">Its space could not be read. <button type="button" onClick={onRetry} className={`rounded text-link hover:underline ${FOCUS_RING}`}>Try again</button></span> : <span className="text-text-muted">Loading…</span>)
    : space === null ? <span className="text-text-muted">Not known</span>
      : <Link to={spaceHref(space)} className={`rounded text-link hover:underline ${FOCUS_RING}`}>{spaceName(space)}</Link>
  const movable = mayMove && !project.personalOwnerId && space?.kind === 'TEAM'

  return (
    <Part label="Space" labelHidden htmlFor="set-space" hint={movable ? 'Moving changes nothing inside it: its members, work, agents and key stay as they are.' : undefined}>
      <div id="set-space" className="text-body text-text-primary">{name}</div>
      {movable && (
        <>
          <div><Button variant="secondary" onClick={() => setMoving(true)}>Move to another space…</Button></div>
          <MoveProjectDialog open={moving} onClose={() => setMoving(false)} project={project} fromSpaceId={space.id} />
        </>
      )}
    </Part>
  )
}
