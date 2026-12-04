import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@agenthix/ui/primitives'
import { NewProjectDialog } from '../../projects/screen/NewProjectDialog'
import type { SpaceViewOf } from '../spaceView'
import { useHoldSpacePage } from './SpaceFrame'

/** Only a team space's admins create its projects (S7, D1.15); hq refuses anyone else whatever is drawn. */
export const mayCreateProjectIn = (view: Pick<SpaceViewOf, 'kind' | 'myRole'>) => view.kind === 'TEAM' && view.myRole === 'ADMIN'

/**
 * New project from a space's pages (N14): the dialog opens on the space, or on Your space for a personal project,
 * which only its owner is ever shown (S14). Everything else in the form the dialog reads itself.
 *
 * Only the button follows the person's role. Once open, the dialog stays until they close it, whatever a re-read of
 * the space says meanwhile: if they are no longer its admin, it keeps what they typed and says why Create is refused
 * (states table, *New project*), and the page under it is held where it is.
 */
export function SpaceNewProject({ view }: { view: SpaceViewOf }) {
  const [open, setOpen] = useState(false)
  useHoldSpacePage(open)
  const yourSpace = view.kind === 'PERSON'
  const mayCreate = yourSpace || mayCreateProjectIn(view)
  if (!mayCreate && !open) return null
  return (
    <>
      {mayCreate && <Button leadingIcon={<Plus size={14} aria-hidden />} onClick={() => setOpen(true)}>New project</Button>}
      <NewProjectDialog
        open={open}
        onClose={() => setOpen(false)}
        {...(yourSpace ? { yourSpace: true } : { spaceId: view.id })}
      />
    </>
  )
}
