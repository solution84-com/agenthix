import { useState, type ReactNode } from 'react'
import { Info } from 'lucide-react'
import { useQuery, getProjects, getRoleToAsk } from 'wasp/client/operations'
import { useTaskRights } from '../../shared/hooks/useTaskRights'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { PersonProfileTrigger } from '../../people/PersonProfileCard'
import type { RoleToAsk } from '../roleToAsk'
import { retryUnlessDenied } from '../place/retryUnlessDenied'

const LINK = `rounded text-link underline ${FOCUS_RING}`

/**
 * Said once, at the top of what can't be changed (tasks.md T5a), as information and never as a warning: a toned box is
 * not the design system's (`ui/DESIGN-SYSTEM.md`, Messages), so it is a quiet line with its mark.
 */
export function LockedLine({ lead, children }: { lead: string; children?: ReactNode }) {
  return (
    <div role="note" className="flex gap-2 text-small text-text-secondary" data-testid="locked-line">
      <Info size={14} aria-hidden className="mt-0.5 shrink-0 text-text-muted" />
      <p className="min-w-0"><span className="font-medium text-text-primary">{lead}</span>{children && <> {children}</>}</p>
    </div>
  )
}

/**
 * The one to ask: named where there is one, else "a project admin" or, where the project has none left, "an organisation
 * admin", which unfolds their names (tasks.md T5a, T5b). Each name opens their profile.
 */
function AskWhom({ ask, role }: { ask: RoleToAsk; role: string }) {
  const [open, setOpen] = useState(false)
  const { admins } = ask
  const who = ask.from === 'organisation' ? 'organisation admin' : 'project admin'
  const article = ask.from === 'organisation' ? 'an' : 'a'
  if (admins.length === 0) return <>ask {article} {who} to make you a {role}.</>
  if (admins.length === 1) {
    return <>ask {article} {who} to make you a {role}: <span className="text-link underline"><PersonProfileTrigger userId={admins[0].userId}>{admins[0].name}</PersonProfileTrigger></span>.</>
  }
  return (
    <>
      ask {article}{' '}
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className={LINK}>{who}</button>
      {' '}to make you a {role}.
      {open && (
        <span className="mt-1 block" data-testid="admins-to-ask">
          {admins.map((a, i) => (
            <span key={a.userId}>
              {i > 0 && ', '}
              <span className="text-link underline"><PersonProfileTrigger userId={a.userId}>{a.name}</PersonProfileTrigger></span>
            </span>
          ))}
        </span>
      )}
    </>
  )
}

/**
 * What the person's role in a task's project lets them do, and whom to ask for more (tasks.md T5a); that it is closed,
 * where it is. Nothing for who may change everything, and nothing while it is read: the fields say the rest.
 */
export function RoleLine({ project, comments = true }: {
  project: { id: string; name: string }
  /** Whether they may comment: a demo's visitor may not (access.md A6b). */
  comments?: boolean
}) {
  const { data } = useQuery(getRoleToAsk, { projectId: project.id }, { retry: retryUnlessDenied })
  const ask = data as RoleToAsk | undefined
  if (!ask) return null
  if (ask.closed) return <LockedLine lead={`${project.name} is closed:`}>nothing in it changes.</LockedLine>
  if (ask.role === 'VIEWER') {
    return (
      <LockedLine lead={`You’re a Viewer in ${project.name}.`}>
        {comments ? 'You can read and comment.' : 'You can read it.'} To plan here too, <AskWhom ask={ask} role="Planner" />
      </LockedLine>
    )
  }
  if (ask.role === 'PLANNER') {
    return (
      <LockedLine lead={`You’re a Planner in ${project.name}.`}>
        You can change the plan. To choose agents and run tasks too, <AskWhom ask={ask} role="Member" />
      </LockedLine>
    )
  }
  return null
}

/**
 * The same line where a page leaves out what the person may not do (tasks.md T5b): above its list, beside its actions.
 * `when` says whether the page left anything out; nothing is said otherwise, nor while the project is read. `addedOnly`
 * leaves out someone the project is only open to, where another line already says whom to ask (the Overview's). A page in
 * the project's own frame (`framed`, the default) says nothing of its being closed: the frame's line does, with Reopen.
 */
export function PageRoleLine({ projectId, when, addedOnly = false, framed = true, className = '' }: {
  projectId: string
  when: boolean
  addedOnly?: boolean
  framed?: boolean
  className?: string
}) {
  const rights = useTaskRights(projectId)
  const { data } = useQuery(getProjects)
  const project = (Array.isArray(data) ? (data as { id: string; name: string; myRole: string | null; closedAt?: unknown }[]) : []).find(p => p.id === projectId)
  if (!when || !rights.known || !project) return null
  if (framed && project.closedAt) return null
  if (addedOnly && project.myRole == null && !project.closedAt) return null
  return <div className={className}><RoleLine project={{ id: projectId, name: project.name }} comments={!rights.whyNotComment} /></div>
}
