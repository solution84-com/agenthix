import type { ComponentType } from 'react'
import { AgentPanel } from './AgentPanel'
import { AdminPanel } from '../../../admin/components/AdminMenu'
import {
  BoardsPanelView, RoutinesPanelView, WorkroomsPanelView, WorkspacesPanelView, YourArtefactsPanelView, YourTasksPanelView,
} from './ListPanels'
import { ProjectsPanel } from './ProjectsPanel'
import { RoadmapPanel } from './RoadmapPanel'
import { SpacesPanel } from './SpacesPanel'
import type { SlotPlace } from './slotState'

/** Each place's panel, by its id in `slotPlaces.ts`, drawn from the parts in `PanelChrome` and `panelParts`. */
export const SLOT_PANELS: Record<SlotPlace, ComponentType> = {
  agent: AgentPanel,
  admin: AdminPanel,
  spaces: SpacesPanel,
  projects: ProjectsPanel,
  roadmap: RoadmapPanel,
  boards: BoardsPanelView,
  tasks: YourTasksPanelView,
  artefacts: YourArtefactsPanelView,
  workspaces: WorkspacesPanelView,
  routines: RoutinesPanelView,
  workrooms: WorkroomsPanelView,
}
