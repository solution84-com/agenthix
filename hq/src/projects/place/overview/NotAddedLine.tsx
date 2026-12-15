import { useState } from 'react'
import { useQuery, getProjectMembers, getUserSettings } from 'wasp/client/operations'
import { useAuth } from 'wasp/client/auth'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import type { ProjectRole } from '@agenthix/core'
import { useTakeOver } from '../../screen/TakeOver'
import { TAP_LINE } from './AttentionList'

type Member = { userId: string; role: ProjectRole; person: { name: string; state: string } }

const LINK = `rounded text-link hover:underline ${TAP_LINE} ${FOCUS_RING}`

/** "Ada", "Ada and Ben", "Ada, Ben and Cleo". */
function listed(names: string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/**
 * Who to ask for the work (adr-0232), over the Overview of someone who sees the tasks without having been added: one of
 * its admins, whose names open in place. An organisation admin without the work is offered taking the project over,
 * whatever role they have: nobody adds or raises themselves. Nothing while it is closed: nobody is added to it then.
 */
export function NotAddedLine({ project }: { project: { id: string; name: string; seesWork?: boolean; closedAt?: unknown } }) {
  const outside = project.seesWork === false && !project.closedAt
  const { data: me } = useAuth()
  const { data: members } = useQuery(getProjectMembers, { projectId: project.id }, { enabled: outside })
  const { data: settings } = useQuery(getUserSettings, undefined, { enabled: outside })
  const takeOver = useTakeOver()
  const [named, setNamed] = useState(false)
  if (!outside || !members || !me) return null
  const people = members as unknown as Member[]
  const added = people.some(m => m.userId === me.id)
  const mayTakeOver = (settings as { role?: string } | undefined)?.role === 'ADMIN'
  if (added && !mayTakeOver) return null
  const admins = people.filter(m => m.role === 'ADMIN' && m.person.state === 'active').map(m => m.person.name)
  const ask = admins.length === 0
    ? 'ask an organisation admin'
    : <>ask <button type="button" aria-expanded={named} className={LINK} onClick={() => setNamed(!named)}>one of its admins</button></>
  return (
    <div data-testid="not-added" className="border-b border-border-subtle px-4 py-2 text-small text-text-secondary lg:px-6">
      {added ? 'You have its tasks. ' : 'You can see its tasks. '}To do the work, {ask} to {added ? 'make you a Member' : 'add you'}
      {mayTakeOver && <>, or <button type="button" className={LINK} onClick={() => takeOver.ask(project)}>take it over</button></>}.
      {named && <span role="status">{` ${admins.length === 1 ? 'Its admin is' : 'Its admins are'} ${listed(admins)}.`}</span>}
      {takeOver.dialogs}
    </div>
  )
}
