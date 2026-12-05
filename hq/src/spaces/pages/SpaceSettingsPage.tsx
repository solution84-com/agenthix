import { useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useQuery, useAction, getExecutionSites, updateSpace, changeSpaceKey, appointSpaceAdmin } from 'wasp/client/operations'
import { Button, FormField, Input, NativeSelect, Textarea } from '@agenthix/ui/primitives'
import { toast, useBackgroundRead } from '@agenthix/ui/attention'
import { useAttention } from '../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../shared/failureWords'
import type { SpaceViewOf } from '../spaceView'
import { SpaceFrame } from '../components/SpaceFrame'
import { spaceHref } from '../../shared/components/sidebar/spaceNav'
import { PersonChooser } from '../components/PersonChooser'
import { isKeyTakenFailure, keyTakenWords, spaceKeyProblem } from '../components/spaceWords'
import { useNoAdmin } from '../components/useNoAdmin'

type Site = { id: string; siteId: string; label: string; status: string; isDefault: boolean }
type Attention = ReturnType<typeof useAttention>

/** The select's value for a stored default site that is not listed (unread, or gone): left as it is. */
const KEPT = '__kept'
const H2 = 'text-body font-medium text-text-primary'

/** The organisation's sites; when they could not be read, `unread` is the nudge to draw where the site goes. */
function useSites(): { sites: Site[] | undefined; unread: ReactNode } {
  const query = useQuery(getExecutionSites)
  const read = useBackgroundRead(query, { what: 'The sites' })
  return { sites: query.data as Site[] | undefined, unread: read.failedWithoutData ? read.nudge : null }
}

/** The default site's name; while the sites are unread, or for one no longer listed, it says so rather than guess. */
function siteWords(view: SpaceViewOf, sites: Site[] | undefined): string {
  if (!view.defaultSiteId) return "HQ's default site"
  if (!sites) return '…'
  return sites.find(s => s.id === view.defaultSiteId)?.label ?? 'A site that is no longer connected'
}

/** Name, description and default site: its admins change them (N17); hq refuses anyone else. */
function SpaceFields({ view, attention }: { view: SpaceViewOf; attention: Attention }) {
  const { sites, unread } = useSites()
  const save = useAction(updateSpace)
  const current = sites?.find(s => s.id === view.defaultSiteId)
  const [name, setName] = useState(view.name)
  const [description, setDescription] = useState(view.description ?? '')
  const [siteId, setSiteId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const chosenSite = siteId ?? (view.defaultSiteId && !current ? KEPT : current?.siteId ?? '')

  const submit = async () => {
    setBusy(true)
    try {
      // The site is sent only when it was changed here: a rename never moves, or clears, the default site.
      await save({ spaceId: view.id, name: name.trim(), description: description.trim() || null, ...(siteId === null || siteId === KEPT ? {} : { siteId: siteId || null }) })
    } catch (err) {
      attention.show({ title: `${view.name} was not changed`, text: pressFailureWords(err), retry: () => void submit() })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form aria-label="Space settings" onSubmit={e => { e.preventDefault(); void submit() }} className="max-w-xl space-y-4">
      <FormField label="Name" htmlFor="space-settings-name"><Input id="space-settings-name" value={name} onChange={e => setName(e.target.value)} required /></FormField>
      <FormField label="Description" htmlFor="space-settings-description">
        <Textarea id="space-settings-description" rows={2} value={description} onChange={e => setDescription(e.target.value)} />
      </FormField>
      <FormField label="Default site" htmlFor="space-settings-site" hint="Where a new project in it runs unless its creator picks another.">
        {/* Unread, the sites are not offered as if HQ's default were the only one: it says so, with Try again. */}
        {unread ?? (
          <NativeSelect id="space-settings-site" value={chosenSite} onChange={e => setSiteId(e.target.value)}>
            {view.defaultSiteId && !current && <option value={KEPT}>{siteWords(view, sites)}</option>}
            <option value="">HQ's default site</option>
            {(sites ?? []).filter(s => s.status !== 'REVOKED' || s.id === view.defaultSiteId).map(s => <option key={s.siteId} value={s.siteId}>{s.label}</option>)}
          </NativeSelect>
        )}
      </FormField>
      <Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save'}</Button>
    </form>
  )
}

/** What its members read (N17). */
function SpaceFacts({ view }: { view: SpaceViewOf }) {
  const { sites, unread } = useSites()
  return (
    <dl className="max-w-xl space-y-3 text-body">
      <div><dt className="text-small text-text-muted">Name</dt><dd className="text-text-primary">{view.name}</dd></div>
      <div><dt className="text-small text-text-muted">Description</dt><dd className="text-text-primary">{view.description || 'None'}</dd></div>
      <div><dt className="text-small text-text-muted">Default site</dt><dd className="text-text-primary">{view.defaultSiteId && unread ? unread : siteWords(view, sites)}</dd></div>
      <p className="text-small text-text-muted">Its admins change these.</p>
    </dl>
  )
}

/** The key, an org admin's (N17); General keeps its own. */
function SpaceKey({ view, attention }: { view: SpaceViewOf; attention: Attention }) {
  const change = useAction(changeSpaceKey)
  const navigate = useNavigate()
  const [key, setKey] = useState(view.key)
  const [busy, setBusy] = useState(false)
  // The key hq refused as taken: shown under the field until the key changes.
  const [takenKey, setTakenKey] = useState<string | null>(null)
  if (view.key === 'general') {
    return <section className="space-y-1"><h2 className={H2}>Key</h2><p className="text-small text-text-muted">general · General's key can't change.</p></section>
  }
  const problem = key === view.key ? null : spaceKeyProblem(key) ?? (key === takenKey ? keyTakenWords(key) : null)
  const submit = async () => {
    setBusy(true)
    try {
      const saved = await change({ spaceId: view.id, key })
      navigate(spaceHref({ kind: 'TEAM', key: saved.key }, 'settings'), { replace: true })
    } catch (err) {
      if (isKeyTakenFailure(err)) { setTakenKey(key); return }
      attention.show({ title: 'The key was not changed', text: pressFailureWords(err), retry: () => void submit() })
    } finally {
      setBusy(false)
    }
  }
  return (
    <form aria-label="Space key" onSubmit={e => { e.preventDefault(); void submit() }} className="max-w-xl space-y-2">
      <FormField label="Key" htmlFor="space-settings-key" hint={problem ? undefined : `Its address: /spaces/${key}. Old links stop working when it changes.`} error={problem ?? undefined}>
        <Input id="space-settings-key" value={key} onChange={e => setKey(e.target.value.toLowerCase())} />
      </FormField>
      <Button type="submit" variant="secondary" disabled={busy || !!problem || key === view.key}>{busy ? 'Saving…' : 'Change key'}</Button>
    </form>
  )
}

/** S8, N17: a space whose last admin left; an org admin appoints one. */
function AppointAdmin({ view, attention }: { view: SpaceViewOf; attention: Attention }) {
  const appoint = useAction(appointSpaceAdmin)
  const submit = async (userId: string, name: string) => {
    try {
      await appoint({ spaceId: view.id, userId })
    } catch (err) {
      attention.show({ title: `${name} was not appointed`, text: pressFailureWords(err), retry: () => void submit(userId, name) })
      return
    }
    // The section goes once hq reads an admin, and Settings names no admins: the toast says who it is.
    toast(`${name} is now ${view.name}'s admin`)
  }
  return (
    <section aria-label="Appoint an admin" className="max-w-xl space-y-2">
      <h2 className={H2}>No admin</h2>
      <p className="text-small text-text-muted">{view.name} has no admin, so nobody can add its people or create its projects. Appoint one; they manage it from then on.</p>
      <PersonChooser label="Find someone to appoint" leftOut={new Set()} onPick={p => void submit(p.userId, p.name)} />
    </section>
  )
}

/**
 * A team space's Settings (N17): its admins edit; members read; an org admin also has the key and, with no admin,
 * appoints one, first, as what most needs doing.
 */
export function SpaceSettingsBody({ view }: { view: SpaceViewOf }) {
  const { isOrgAdmin, hasNoAdmin } = useNoAdmin()
  const attention = useAttention()
  return (
    <>
      {hasNoAdmin(view) && <AppointAdmin view={view} attention={attention} />}
      {view.myRole === 'ADMIN' ? <SpaceFields key={view.id} view={view} attention={attention} /> : <SpaceFacts view={view} />}
      {isOrgAdmin && <SpaceKey key={view.key} view={view} attention={attention} />}
      {attention.dialog}
    </>
  )
}

export function SpaceSettingsPage() {
  const { spaceKey = '' } = useParams()
  return (
    <SpaceFrame spaceKey={spaceKey} section="settings">
      {view => <SpaceSettingsBody view={view} />}
    </SpaceFrame>
  )
}
