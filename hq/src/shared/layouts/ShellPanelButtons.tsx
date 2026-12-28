import type { ReactNode } from 'react'
import { useLocation } from 'react-router'
import { FOCUS_RING, ROW_ITEM, Tooltip } from '@agenthix/ui/primitives'
import { Bell, Activity, MessageCircleQuestionMark } from 'lucide-react'
import { useShellPanels } from '../context/useShellPanels'
import { useShellCounts } from './useShellCounts'
import { formatCount, runsWords } from './shellCountWords'
import { DRAWER_ROW, drawerRowState } from '../components/sidebar/mainNav'

const onRunsPage = (pathname: string) => pathname === '/runs' || pathname.startsWith('/runs/')

/**
 * Questions, Notifications and Runs on the right rail, stacked (polish round 1, f6; Questions, 27 December 2026). They sit together because they behave alike:
 * each floats its panel from the rail, over whatever is there, and carries a count. Questions' counts those still to answer; Runs' badge counts what needs the person; its tooltip says what is
 * running. Runs is not one of the places, so on the Runs page its icon is the one highlighted.
 */
export function ShellPanelButtons() {
  const { activePanel, toggleQuestions, toggleNotifications, toggleRuns } = useShellPanels()
  const counts = useShellCounts()
  const { pathname } = useLocation()
  const runs = runsWords(counts)
  const runsName = ['Runs', runs.needs, runs.running].filter(Boolean).join(', ')

  return (
    <div className="flex shrink-0 flex-col items-center gap-2">
      <PanelButton
        label="Questions"
        name={counts.openQuestions > 0 ? `Questions, ${counts.openQuestions} to answer` : counts.questionsUnread ? 'Questions, could not be read' : 'Questions'}
        tooltip={counts.questionsUnread ? 'Questions · could not be read' : 'Questions'}
        unread={counts.questionsUnread}
        badge={counts.openQuestions}
        badgeClass="bg-warning"
        active={activePanel === 'questions'}
        onClick={toggleQuestions}
      >
        <MessageCircleQuestionMark size={18} />
      </PanelButton>
      <PanelButton
        label="Notifications"
        name={counts.unreadNotifications > 0 ? `Notifications, ${counts.unreadNotifications} to look at` : 'Notifications'}
        tooltip="Notifications"
        badge={counts.unreadNotifications}
        badgeClass="bg-danger"
        active={activePanel === 'notifications'}
        onClick={toggleNotifications}
      >
        <Bell size={18} />
      </PanelButton>
      <PanelButton
        label="Runs"
        name={runsName}
        tooltip={runs.running ? `Runs · ${runs.running}` : 'Runs'}
        badge={counts.runsNeedingYou}
        badgeClass="bg-warning"
        active={activePanel === 'runs' || (activePanel === null && onRunsPage(pathname))}
        onClick={toggleRuns}
      >
        <Activity size={18} />
      </PanelButton>
    </div>
  )
}

function PanelButton({ label, name, tooltip, badge, badgeClass, unread = false, active, onClick, children }: {
  label: string
  name: string
  tooltip: string
  badge: number
  badgeClass: string
  /** Its count could not be read: a mark instead of none. */
  unread?: boolean
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip label={tooltip} side="left">
      <button
        type="button"
        onClick={onClick}
        aria-label={name}
        aria-pressed={active}
        className={`relative flex h-9 w-9 items-center justify-center rounded-lg ${FOCUS_RING} ${active ? 'bg-selected text-text-primary' : ROW_ITEM}`}
      >
        {children}
        {unread && <span aria-hidden data-testid={`${label.toLowerCase()}-unread`} className="absolute -top-1 -right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-text-muted text-micro font-medium leading-none text-surface-0">!</span>}
        {badge > 0 && (
          <span
            data-testid={`${label.toLowerCase()}-count`}
            className={`absolute -top-1 -right-1.5 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full text-micro font-medium leading-none text-surface-0 ${badgeClass}`}
          >
            {formatCount(badge)}
          </span>
        )}
      </button>
    </Tooltip>
  )
}

/**
 * Questions, Notifications and Runs as rows in the phone drawer's foot (they are not in the top bar), their counts in words:
 * "3 to answer"; "3 to look at"; "2 need you · 3 running". Choosing one closes the drawer and opens its panel.
 */
export function ShellPanelRows({ onOpen }: { onOpen: () => void }) {
  const { activePanel, toggleQuestions, toggleNotifications, toggleRuns } = useShellPanels()
  const counts = useShellCounts()
  const runs = runsWords(counts)
  const notes = counts.unreadNotifications > 0 ? `${formatCount(counts.unreadNotifications)} to look at` : null
  return (
    <>
      <button type="button" aria-pressed={activePanel === 'questions'} onClick={() => { onOpen(); toggleQuestions() }} className={`${DRAWER_ROW} ${drawerRowState(false)}`}>
        <MessageCircleQuestionMark size={18} aria-hidden className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">Questions</span>
        {counts.openQuestions > 0 && <span className="shrink-0 text-small font-medium text-warning">{formatCount(counts.openQuestions)} to answer</span>}
        {counts.questionsUnread && <span className="shrink-0 text-small text-text-muted">Could not be read</span>}
      </button>
      <button type="button" aria-pressed={activePanel === 'notifications'} onClick={() => { onOpen(); toggleNotifications() }} className={`${DRAWER_ROW} ${drawerRowState(false)}`}>
        <Bell size={18} aria-hidden className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">Notifications</span>
        {notes && <span className="shrink-0 text-small font-medium text-warning">{notes}</span>}
      </button>
      <button type="button" aria-pressed={activePanel === 'runs'} onClick={() => { onOpen(); toggleRuns() }} className={`${DRAWER_ROW} ${drawerRowState(false)}`}>
        <Activity size={18} aria-hidden className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">Runs</span>
        {(runs.needs || runs.running) && (
          <span className="shrink-0 text-small text-text-muted">
            {runs.needs && <span className="font-medium text-warning">{runs.needs}</span>}
            {runs.needs && runs.running && ' · '}
            {runs.running}
          </span>
        )}
      </button>
    </>
  )
}
