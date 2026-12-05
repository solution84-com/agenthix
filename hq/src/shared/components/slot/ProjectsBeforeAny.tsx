import { Link } from 'react-router'
import { Plus } from 'lucide-react'
import { NewProjectDialog } from '../../../projects/screen/NewProjectDialog'
import { ListPanel } from './ListPanel'
import { PanelFoot } from './PanelChrome'
import { FOOT_ACTION, FOOT_LINK } from './panelParts'
import { useSlotPanel } from './SlotContext'

const TITLE = 'Projects'

function NewProjectFoot() {
  const { showDialog } = useSlotPanel()
  return (
    <PanelFoot>
      <button
        type="button"
        onClick={() => showDialog(<NewProjectDialog open onClose={() => showDialog(null)} />)}
        className={FOOT_ACTION}
      >
        <Plus size={13} aria-hidden />New project
      </button>
      <Link to="/projects" className={`ml-auto ${FOOT_LINK}`}>All projects →</Link>
    </PanelFoot>
  )
}

/**
 * The Projects panel before any project (L10): a list panel of projects, built as every place's is (places.md §4):
 * Find a project, Pinned, Recent by date, then New project and All projects. Built from HQ's lists for the viewer, so a
 * project they lost access to is never named (R3).
 */
export function ProjectsBeforeAny() {
  return (
    <ListPanel config={{
      kind: 'PROJECT', title: TITLE, what: 'Your projects', find: 'Find a project', noMatch: 'No project matches.',
      empty: 'Projects you pin or open show here.', avatars: true, foot: <NewProjectFoot />,
    }} />
  )
}
