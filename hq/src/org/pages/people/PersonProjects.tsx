import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from 'wasp/client/auth'
import { useQuery, useAction, getProjects, addProjectMember, setProjectMemberRole } from 'wasp/client/operations'
import { Button, NativeSelect, FOCUS_RING } from '@agenthix/ui/primitives'
import { ProjectRoleMenu, firstName, refuseRaisingOwn, type ProjectRoleData } from '@agenthix/ui/people'
import type { OrgPersonView } from '../../../settings/orgPeopleQueries'
import { useAttentionWhen } from '@agenthix/ui/attention'
import { useRoleChange } from '../../../projects/place/members/useRoleChange'
import { pressFailureWords } from '../../../shared/failureWords'

type ProjectChoice = { id: string; key: string; name: string; personalOwnerId: string | null }
type Role = ProjectRoleData

function PersonsRole({ projectId, person, role, isMe, label }: { projectId: string; person: OrgPersonView['person']; role: Role; isMe: boolean; label: string }) {
  const setRole = useAction(setProjectMemberRole)
  const roles = useRoleChange()
  return (
    <>
      <ProjectRoleMenu
        label={label} value={role} align="right" refused={isMe ? refuseRaisingOwn(role) : undefined}
        note={isMe ? 'Another of its admins gives you a higher role, or you take the project over.' : undefined}
        onChange={to => roles.change({ who: person.name, kind: isMe ? 'you' : 'person', from: role, to, save: () => setRole({ projectId, userId: person.userId, role: to }) })}
      />
      {roles.dialogs}
    </>
  )
}

function AddToProject({ person, options, onDone }: { person: OrgPersonView['person']; options: ProjectChoice[]; onDone: () => void }) {
  const add = useAction(addProjectMember)
  const [projectId, setProjectId] = useState('')
  const [role, setRole] = useState<Role>('MEMBER')
  const [error, setError] = useState<string | null>(null)
  const errorDialog = useAttentionWhen(error, { kind: 'alert' })

  async function submit() {
    setError(null)
    try { await add({ projectId, userId: person.userId, role }); setProjectId(''); onDone() } catch (e) { setError(pressFailureWords(e)) }
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect size="sm" aria-label="Project to add" className="w-auto" value={projectId} onChange={e => setProjectId(e.target.value)}>
          <option value="">Add to a project…</option>
          {options.map(p => <option key={p.id} value={p.id}>{p.name} ({p.key})</option>)}
        </NativeSelect>
        <ProjectRoleMenu label="Add as" value={role} onChange={setRole} />
        <Button size="sm" disabled={!projectId} onClick={() => void submit()}>Add</Button>
      </div>
      {errorDialog}
    </div>
  )
}

export function PersonProjects({ view }: { view: OrgPersonView }) {
  const { person, projects, privateProjectCount } = view
  const { data } = useQuery(getProjects)
  const { data: me } = useAuth()
  const isMe = me?.id === person.userId
  const [adding, setAdding] = useState(false)
  const active = person.state === 'active'
  const inIds = projects.map(p => p.id)
  const options = (data ?? []).filter(p => !p.personalOwnerId && !inIds.includes(p.id))
  const first = firstName(person.name)
  return (
    <section aria-label="Projects">
      <h2 className="flex items-baseline justify-between text-micro font-medium uppercase tracking-wide text-text-muted">
        <span>Projects</span>
        {/* Nobody adds themselves (adr-0232): an organisation admin takes a project over, from the project. */}
        {active && !isMe && options.length > 0 && (
          <button type="button" onClick={() => setAdding(a => !a)} aria-expanded={adding} className={`rounded text-small font-normal normal-case tracking-normal text-link hover:underline ${FOCUS_RING}`}>
            Add to a project
          </button>
        )}
      </h2>
      {adding && <AddToProject person={person} options={options} onDone={() => setAdding(false)} />}
      {projects.length === 0 && <p className="mt-2 text-body text-text-muted">{active ? 'Not in any project you can see.' : 'In no project.'}</p>}
      <ul className="mt-1 divide-y divide-border-subtle">
        {projects.map(p => (
          <li key={p.id} className="flex items-center gap-x-4 py-2.5">
            <div className="min-w-0 flex-1">
              <Link to={`/projects/${p.key}`} className={`rounded block truncate text-body font-medium text-text-primary hover:underline ${FOCUS_RING}`}>{p.name}</Link>
              <div className="truncate text-small text-text-muted">
                {p.openTaskCount === 0 ? 'No open tasks' : `On ${first}'s behalf: ${p.openTaskCount} open`}
              </div>
            </div>
            {active && <PersonsRole projectId={p.id} person={person} role={p.role} isMe={isMe} label={`Role of ${person.name} in ${p.name}`} />}
          </li>
        ))}
      </ul>
      {privateProjectCount > 0 && (
        <p className="mt-2 text-small text-text-muted">
          and {privateProjectCount} private {privateProjectCount === 1 ? 'project' : 'projects'} you are not in
        </p>
      )}
    </section>
  )
}
