import { useState, type ReactNode } from 'react'
import { useQuery, getUserSettings } from 'wasp/client/operations'
import type { ProjectCardAction } from '@agenthix/ui/projects'
import { MoveProjectDialog } from '../../projects/screen/MoveProjectDialog'
import type { SpaceViewOf } from '../spaceView'

type Movable = { id: string; name: string }

/** The press on a card: short, its accessible name saying where it goes, as Settings' *Move to another space…* does. */
export const moveAction = (project: Movable, onPress: () => void): ProjectCardAction =>
  ({ label: 'Move…', name: `Move ${project.name} to another space…`, onPress })

/**
 * *Move to another space…* on a space's Projects list (spaces spec S20): an org admin's act, whatever their standing
 * in the space, so it is read from their role and never from the view's standing (an org admin who is also a space
 * member stands as a member). Only a team space's projects move (S24). hq refuses anyone else whatever is drawn.
 */
export function useSpaceProjectMove(view: Pick<SpaceViewOf, 'id' | 'kind'>): {
  action: ((project: Movable) => ProjectCardAction) | undefined
  dialog: ReactNode
} {
  const { data: me } = useQuery(getUserSettings)
  const [moving, setMoving] = useState<Movable | null>(null)
  const mayMove = view.kind === 'TEAM' && (me as { role?: string } | undefined)?.role === 'ADMIN'
  if (!mayMove) return { action: undefined, dialog: null }
  return {
    action: project => moveAction(project, () => setMoving(project)),
    dialog: moving && <MoveProjectDialog open onClose={() => setMoving(null)} project={moving} fromSpaceId={view.id} />,
  }
}
