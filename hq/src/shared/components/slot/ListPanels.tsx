/**
 * The places' list panels (places.md §4; panel-slot.md P16): each its kind, its words and its foot, drawn by the one
 * `ListPanel`. Every row is a link, so a choice keeps the place's panel (P3).
 */
import { ListPanel } from './ListPanel'
import { ListPanelFoot } from './ListPanelFoot'
import { YourTaskFilters } from './YourTaskFilters'

export function BoardsPanelView() {
  return (
    <ListPanel config={{
      kind: 'BOARD', title: 'Boards', what: 'Your boards', find: 'Find a board', noMatch: 'No board matches.',
      empty: 'Boards you pin or open show here.',
      foot: <ListPanelFoot action={{ label: 'New board', href: '/boards?new=board' }} all={{ label: 'All boards', href: '/boards' }} />,
    }} />
  )
}

export function YourTasksPanelView() {
  return (
    <ListPanel config={{
      kind: 'TASK', title: 'Your tasks', what: 'Your tasks', find: 'Find a task', noMatch: 'No task matches.',
      empty: 'Tasks you pin or open show here.',
      section: <YourTaskFilters />,
      foot: <ListPanelFoot action="newTask" all={{ label: 'Your tasks', href: '/tasks' }} />,
    }} />
  )
}

export function YourArtefactsPanelView() {
  return (
    <ListPanel config={{
      kind: 'ARTEFACT', title: 'Your artefacts', what: 'Your artefacts', find: 'Find an artefact', noMatch: 'No artefact matches.',
      empty: 'Artefacts you pin or open show here.',
      foot: <ListPanelFoot all={{ label: 'Your artefacts', href: '/artefacts' }} />,
    }} />
  )
}

export function WorkspacesPanelView() {
  return (
    <ListPanel config={{
      kind: 'WORKSPACE', title: 'Workspaces', what: 'Your workspaces', find: 'Find a workspace', noMatch: 'No workspace matches.',
      empty: 'Workspaces you pin or open show here.',
      foot: <ListPanelFoot all={{ label: 'All workspaces', href: '/workspaces' }} />,
    }} />
  )
}

export function RoutinesPanelView() {
  return (
    <ListPanel config={{
      kind: 'ROUTINE', title: 'Routines', what: 'Your routines', find: 'Find a routine', noMatch: 'No routine matches.',
      empty: 'Routines you pin or open show here.',
      foot: <ListPanelFoot action={{ label: 'New routine', href: '/routines?new=routine' }} all={{ label: 'All routines', href: '/routines' }} />,
    }} />
  )
}

export function WorkroomsPanelView() {
  return (
    <ListPanel config={{
      kind: 'WORKROOM', title: 'Workrooms', what: 'Your workrooms', find: 'Find a workroom', noMatch: 'No workroom matches.',
      empty: 'Workrooms you pin or open show here.',
      avatars: true,
      // No New workroom: nothing makes one on its own; a project's Workroom comes with the project.
      foot: <ListPanelFoot all={{ label: 'All workrooms', href: '/workrooms' }} />,
    }} />
  )
}
