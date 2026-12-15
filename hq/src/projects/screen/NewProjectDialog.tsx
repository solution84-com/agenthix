import { useId, useState } from 'react'
import { useNavigate } from 'react-router'
import { deriveProjectKey } from '@agenthix/core'
import {
  useAction, useQuery, createPersonalProject, createProject, getSpaces, getSpace, getExecutionSites, getBillingProfileChoices,
  getUserSettings, getProjects,
} from 'wasp/client/operations'
import { Modal, FormField, Input, Textarea, Button, NativeSelect, DateField } from '@agenthix/ui/primitives'
import { isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { useAttention } from '../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../shared/failureWords'
import { datesProblem } from './projectDays'
import { AccessChoices } from './AccessChoices'
import type { AccessLevel } from './accessWords'
import { NO_TEAM_SPACE, nameHint, newProjectSpaces, refusedFrom, startingSpace, type SpaceRow } from './newProjectSpaces'

/**
 * A site a project may be put on: not revoked. `id` is the site's row, which a space's default names. `label` is as
 * `getExecutionSites` sends it, HQ's own site already tagged "· HQ's site".
 */
export interface NewProjectSite { siteId: string; label: string; isDefault: boolean; id?: string }
export interface NewProjectBillingProfile { id: string; name: string; isDefault: boolean }

type SiteRow = { id: string; siteId: string; label: string; status: string; isDefault: boolean }

/**
 * Which of the form's choices are drawn. *Who can see its tasks* and *Where it runs* only in a team space (a personal
 * project is private and runs where the person's own space is kept). *Where it runs* is shown with any site (N14),
 * and is a choice only with more than one (`pickSite`); with one it reads as that site. *AI cost billed to* only in a
 * team space, with two or more billing profiles, and only to an organisation admin.
 */
export function newProjectFields(o: { personal: boolean; siteCount: number; profileCount: number; isOrgAdmin: boolean }) {
  return {
    access: !o.personal,
    site: !o.personal && o.siteCount > 0,
    pickSite: !o.personal && o.siteCount > 1,
    billing: !o.personal && o.isOrgAdmin && o.profileCount >= 2,
  }
}

/**
 * *New project* (spaces screens N14): the space (the one it was opened from, changeable to another the person
 * administers, or their own space), Name with the hint to name it for what it does, Key, Description, optional start
 * and finish, who can see its tasks (only its people, its space, the organisation), and where it runs (the space's
 * default). The creator becomes its first admin and only member; *Create project* opens it. The dialog reads what it
 * offers itself, so a caller gives it only the space it was opened from.
 */
export function NewProjectDialog({ open, onClose, spaceId, yourSpace = false }: {
  open: boolean
  onClose: () => void
  /** The space it was opened from, by id (a team space, or the person's own); one the person does not administer is not offered. */
  spaceId?: string
  /** Opened from Your space: starts on the person's own space, a personal project (spaces spec S14). */
  yourSpace?: boolean
}) {
  if (!open) return null
  return <NewProjectForm onClose={onClose} from={spaceId} yourSpace={yourSpace} />
}

function NewProjectForm({ onClose, from, yourSpace }: { onClose: () => void; from?: string; yourSpace: boolean }) {
  const makePersonal = useAction(createPersonalProject)
  const makeShared = useAction(createProject)
  const navigate = useNavigate()
  const attention = useAttention()
  const formId = useId()
  const spacesQuery = useQuery(getSpaces)
  const spacesRead = useBackgroundRead(spacesQuery, { what: 'Your spaces' })
  const { data: siteRows } = useQuery(getExecutionSites)
  const { data: profiles } = useQuery(getBillingProfileChoices)
  const { data: mySettings } = useQuery(getUserSettings)
  const { data: projects } = useQuery(getProjects)

  const rows = (spacesQuery.data ?? []) as SpaceRow[]
  const choices = newProjectSpaces(rows)
  const [chosenId, setChosenId] = useState<string | null>(null)
  // The space the person opened it on or chose, once they no longer administer it: refused there, and no other space
  // is chosen for them.
  const wanted = chosenId ?? (yourSpace ? undefined : from)
  const refused = spacesQuery.data ? refusedFrom(rows, choices, wanted) : null
  const space = refused ? undefined
    : choices.find(c => c.id === chosenId) ?? (yourSpace ? choices.find(c => c.personal) : undefined) ?? startingSpace(choices, from)
  const { data: spaceView } = useQuery(getSpace, { key: space?.key ?? null }, { enabled: !!space && !space.personal })

  const [name, setName] = useState('')
  const [typedKey, setTypedKey] = useState<string | null>(null)
  const [description, setDescription] = useState('')
  const [startsOn, setStartsOn] = useState('')
  const [finishesOn, setFinishesOn] = useState('')
  const [access, setAccess] = useState<AccessLevel>('PRIVATE')
  const [pickedSite, setPickedSite] = useState('')
  const [profileId, setProfileId] = useState('')
  const [busy, setBusy] = useState(false)

  const sites: NewProjectSite[] = ((siteRows ?? []) as SiteRow[])
    .filter(s => s.status !== 'REVOKED')
    .map(s => ({ id: s.id, siteId: s.siteId, label: s.label, isDefault: s.isDefault }))
  const billingProfiles: NewProjectBillingProfile[] = profiles ?? []
  const isOrgAdmin = (mySettings as { role?: string } | undefined)?.role === 'ADMIN'
  const personal = !!space?.personal
  const shown = newProjectFields({ personal, siteCount: sites.length, profileCount: billingProfiles.length, isOrgAdmin })

  const existingKeys = ((projects ?? []) as Array<{ key: string }>).map(p => p.key).filter(Boolean)
  const derivedKey = name.trim() ? deriveProjectKey(name, existingKeys) : ''
  const key = typedKey ?? derivedKey
  const keyIsValid = key === '' || /^[A-Z]{2,6}$/.test(key)
  const dateProblem = datesProblem(startsOn, finishesOn)
  const spaceDefault = (spaceView as { defaultSiteId?: string | null } | undefined)?.defaultSiteId
  const shownSite = pickedSite || (sites.find(s => s.id && s.id === spaceDefault) ?? sites.find(s => s.isDefault) ?? sites[0])?.siteId || ''
  const chosenProfile = profileId || (billingProfiles.find(b => b.isDefault) ?? billingProfiles[0])?.id || ''
  const ready = !!space && !!name.trim() && keyIsValid && !dateProblem
  const siteWords = (s: NewProjectSite) => `${s.label}${s.id && s.id === spaceDefault ? ` · ${space?.name}'s default` : ''}`

  const submit = async () => {
    if (!space) return
    setBusy(true)
    const common = {
      name: name.trim(),
      description: description.trim() || undefined,
      // Only a key the person typed is sent: with none, HQ derives one that is free.
      ...(typedKey ? { key: typedKey } : {}),
      ...(startsOn ? { startsOn } : {}),
      ...(finishesOn ? { finishesOn } : {}),
    }
    try {
      const made = space.personal
        ? await makePersonal(common)
        : await makeShared({
          ...common,
          spaceId: space.id,
          accessLevel: access,
          // Only a site the person picked: with none, HQ puts it on the space's default site.
          ...(shown.pickSite && pickedSite ? { siteId: pickedSite } : {}),
          ...(shown.billing ? { billingProfileId: chosenProfile } : {}),
        })
      onClose()
      navigate(`/projects/${(made as { key: string }).key}`)
    } catch (err) {
      setBusy(false)
      const final = isFinal(err)
      // A refusal (no longer its admin) is final: no Try again, and the spaces are read again so the form says why.
      // The space is held as chosen, so once it drops out of the choices it is refused there by name (N14a), never
      // swapped for another; one still offered stays chosen as it was.
      if (final) {
        setChosenId(space.id)
        void spacesQuery.refetch()
      }
      attention.show({
        title: 'The project was not made',
        text: pressFailureWords(err, 'HQ did not make the project. Nothing was changed.'),
        ...(final ? {} : { retry: () => void submit() }),
      })
    }
  }

  const noTeamSpace = spacesQuery.data && !choices.some(c => !c.personal)
  return (
    // Bounded: on a short window its fields scroll and Create project stays in view under them.
    <Modal open onClose={onClose} title="New project" bounded footer={(
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        {refused
          ? <Button type="submit" form={formId} refusal={{ title: `No project was made in ${refused.name}`, reason: refused.reason, detail: `${refused.reason} Nothing was changed.` }}>Create project</Button>
          : dateProblem && !busy
            // Said at the press as well as under Finishes, which may be scrolled out of view in the bounded dialog.
            ? <Button type="submit" form={formId} refusal={{ title: 'No project was made', reason: dateProblem }}>Create project</Button>
            : <Button type="submit" form={formId} disabled={busy || !ready}>{busy ? 'Creating…' : 'Create project'}</Button>}
      </div>
    )}>
      <form id={formId} className="space-y-4" onSubmit={e => { e.preventDefault(); if (ready && !busy) void submit() }}>
        <FormField label="Space" htmlFor="new-project-space" hint={refused ? refused.reason : noTeamSpace ? NO_TEAM_SPACE : undefined}>
          {spacesRead.failedWithoutData ? spacesRead.nudge : spacesQuery.data && choices.length === 1 && !refused ? (
            // One space to make it in: said, not offered as a choice.
            <output id="new-project-space" className="block py-1.5 text-body text-text-primary">{choices[0].name}</output>
          ) : (
            <NativeSelect id="new-project-space" value={refused ? '' : space?.id ?? ''} disabled={!spacesQuery.data} onChange={e => setChosenId(e.target.value)}>
              {!spacesQuery.data && <option value="">Loading…</option>}
              {refused && <option value="" disabled>{refused.name}</option>}
              {choices.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </NativeSelect>
          )}
        </FormField>
        <FormField label="Name" htmlFor="new-project-name" hint={nameHint(space)}>
          <Input id="new-project-name" value={name} onChange={e => setName(e.target.value)} placeholder={personal ? 'Conference talk' : undefined} autoFocus />
        </FormField>
        <FormField label="Key" htmlFor="new-project-key" hint={keyIsValid ? `Task numbers read ${key || 'KEY'}-1, ${key || 'KEY'}-2…` : undefined} error={keyIsValid ? undefined : 'Two to six letters.'}>
          <Input
            id="new-project-key" value={key} maxLength={6} className="font-mono"
            onChange={e => {
              const next = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6)
              setTypedKey(next === '' ? null : next)
            }}
          />
        </FormField>
        <FormField label="Description (optional)" htmlFor="new-project-description">
          <Textarea id="new-project-description" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="What this project is for" />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Starts (optional)" htmlFor="new-project-starts">
            <DateField id="new-project-starts" value={startsOn} emptyText="Not set" onChange={e => setStartsOn(e.target.value)} />
          </FormField>
          <FormField label="Finishes (optional)" htmlFor="new-project-finishes" error={dateProblem ?? undefined}>
            <DateField id="new-project-finishes" value={finishesOn} emptyText="Not set" onChange={e => setFinishesOn(e.target.value)} />
          </FormField>
        </div>
        {!startsOn && !finishesOn && <p className="-mt-2 text-small text-text-muted">With no dates it is ongoing.</p>}
        {shown.access ? (
          <AccessChoices name="new-project-access" value={access} spaceName={space?.name} onChange={setAccess} />
        ) : space && (
          <p className="text-small text-text-muted">Only you see it. Any agent can work in it for you.</p>
        )}
        {shown.site && (
          <FormField label="Where it runs" htmlFor="new-project-site" hint="Its files are kept there and its agents run there. It can't be moved later.">
            {shown.pickSite ? (
              <NativeSelect id="new-project-site" value={shownSite} onChange={e => setPickedSite(e.target.value)}>
                {sites.map(s => <option key={s.siteId} value={s.siteId}>{siteWords(s)}</option>)}
              </NativeSelect>
            ) : (
              // One site: where it runs, said; hq puts it there.
              <output id="new-project-site" className="block py-1.5 text-body text-text-primary">{siteWords(sites[0])}</output>
            )}
          </FormField>
        )}
        {shown.billing && (
          <FormField label="AI cost billed to" htmlFor="new-project-billing" hint="Which billing profile its cost reports go to.">
            <NativeSelect id="new-project-billing" value={chosenProfile} onChange={e => setProfileId(e.target.value)}>
              {billingProfiles.map(b => <option key={b.id} value={b.id}>{b.name}{b.isDefault ? ' (default)' : ''}</option>)}
            </NativeSelect>
          </FormField>
        )}
        <p className="text-small text-text-muted">You become its first admin and only member.</p>
      </form>
      {attention.dialog}
    </Modal>
  )
}
