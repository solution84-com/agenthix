import { useState } from 'react'
import { ChevronDown, Flag, Plus } from 'lucide-react'
import { Button, MENU_ITEM, PopSheet } from '@agenthix/ui/primitives'
import { TaskTypePill } from '@agenthix/ui/tasks'
import { usePhoneActions } from '../../../../shared/layouts/phoneActions'
import type { ListedProject } from '../../roadmapProjects'
import { EPIC, INITIATIVE } from '../task/addTo'
import { AddMilestoneDialog } from './AddMilestoneDialog'
import { NewCardDialog } from './NewCardDialog'

interface MakesHere { projects: readonly ListedProject[]; /** Whether to ask which; not on the roadmap of one. */ asksProject: boolean; onMade: (id: string) => void }

/** The one thing to do where nothing has a milestone yet (RD9). */
export function FirstMilestone(p: MakesHere) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" leadingIcon={<Plus size={14} aria-hidden />} onClick={() => setOpen(true)}>Add milestone</Button>
      {open && <AddMilestoneDialog {...p} onClose={() => setOpen(false)} />}
    </>
  )
}

type What = 'milestone' | 'epic' | 'initiative'
const CHOICES: { what: What; words: string }[] = [{ what: 'milestone', words: 'Milestone' }, { what: 'epic', words: 'Epic' }, { what: 'initiative', words: 'Initiative' }]

/**
 * + New (RD7): a milestone, an epic or an initiative, the same in Cards and Flow. An ordinary task isn't offered: it would
 * have no card (RD7b). On a phone the three are in the top bar's ⋯. `projects`: those the person plans in.
 */
export function NewOnRoadmap({ projects, asksProject, onMade }: MakesHere) {
  const [open, setOpen] = useState(false)
  const [making, setMaking] = useState<What | null>(null)
  const inTopBar = usePhoneActions(CHOICES.map(({ what }) => ({ label: `New ${what}`, onSelect: () => setMaking(what) })))
  const close = () => setMaking(null)
  return (
    <>
      <span className={`relative ${inTopBar ? 'max-lg:hidden' : ''}`}>
        <Button leadingIcon={<Plus size={14} aria-hidden />} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          New<ChevronDown size={14} aria-hidden className="ml-1 inline" />
        </Button>
        {open && (
          <PopSheet label="New" onClose={() => setOpen(false)} width="sm:w-48">
            {CHOICES.map(({ what, words }) => (
              <button key={what} type="button" role="menuitem" className={`${MENU_ITEM} items-center!`} onClick={() => { setOpen(false); setMaking(what) }}>
                {what === 'milestone' ? <><Flag size={14} aria-hidden className="text-text-muted" />{words}</> : <TaskTypePill name={words} kind={what === 'epic' ? 'EPIC' : 'INITIATIVE'} />}
              </button>
            ))}
          </PopSheet>
        )}
      </span>
      {making === 'milestone' && <AddMilestoneDialog projects={projects} asksProject={asksProject} onMade={onMade} onClose={close} />}
      {(making === 'epic' || making === 'initiative') && <NewCardDialog type={making === 'epic' ? EPIC : INITIATIVE} projects={projects} asksProject={asksProject} onMade={onMade} onClose={close} />}
    </>
  )
}
