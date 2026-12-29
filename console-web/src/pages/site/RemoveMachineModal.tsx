import { useEffect, useState } from 'react'
import { ReadFailure } from '@agenthix/ui/attention'
import { Button, ConfirmDialog, Modal } from '@agenthix/ui/primitives'
import { api } from '../../api/client'
import { pressFailure, type PressFailure } from '../../api/pressFailure'
import { apiRead, becauseOf } from '../../api/quietRead'
import { navigate } from '../../router'
import { sitePath } from '../../shell/menu'
import { sizeWords } from '../backups/words'
import type { FleetHost } from '../dashboard/types'

type OnIt = { project: string | null; person: string | null }
type Goes = { name: string | null; bytes: number; to: string | null }
/**
 * `projects`: where each would go, absent when the site did not say; `fits`: whether all of them have room. When they
 * don't, `others`: the free space of the site's other machines.
 */
type Kept = { count: number; names: string[]; computers?: OnIt[]; fits?: boolean; projects?: Goes[]; others?: { name: string; freeBytes: number | null }[]; older?: unknown[] }
const SHOWN = 10

/** A removal goes on by itself once its site has begun it, whether or not the answer came. */
export const mayStillGo = (name: string, work: string) => ({
  title: `It is not known whether ${name} was removed`,
  text: `The removal may still finish by itself. ${work} This page says if it is leaving. To stop it, choose Keep it in the site.`,
})

/**
 * *Remove from the site…*, on the page of a site's further machine: asks first, saying what goes and what stays, and
 * which projects move to the site's other machines, and which Computers are released, before it leaves.
 */
export function RemoveMachineModal({ host, first, open, onClose, onLeaving, onFailed }: {
  host: FleetHost
  first: { fingerprint: string; siteName: string } | null
  open: boolean
  onClose: () => void
  onLeaving: () => void
  /** Said by the page, since what it reads next may take this away. */
  onFailed: (failure: PressFailure) => void
}) {
  const [busy, setBusy] = useState(false)
  const { read, again } = useKept(open ? host.fingerprint : null)
  const name = host.machineName
  const site = first?.siteName ?? 'its site'
  const remove = () => {
    setBusy(true)
    api<{ left: boolean } | { leaving: object } | { stays: true }>(`/hosts/${host.fingerprint}/leave-site`, { method: 'POST', body: { membershipId: host.membershipId } })
      .then(answer => {
        if ('left' in answer) return navigate(first ? sitePath(first.fingerprint) : '/')
        onLeaving()
      })
      .catch((err: unknown) => {
        onFailed(pressFailure(`${name} was not removed`, err, remove, mayStillGo(name, `The work of Computers on it is saved first. If it can't be, ${name} stays.`)))
        onLeaving()
      })
      .finally(() => { setBusy(false); onClose() })
  }
  if (open && read.kept?.fits === false) return <NoRoom name={name} projects={read.kept.projects ?? []} others={read.kept.others ?? []} onClose={onClose} />
  // Nobody is asked to agree to what could not be read.
  return (
    <ConfirmDialog open={open} title={`Remove ${name} from ${site}?`} confirmLabel={`Remove ${name}`} destructive busy={busy} ready={!!read.kept} onConfirm={remove} onCancel={onClose}>
      <p>{site} stops using it, and its other machines close themselves to it. What the site put on it is removed. {COPIES_STAY}</p>
      {open && <GoesFirst name={name} read={read} again={again} />}
      {!host.online && <p className="mt-2">{name} is not answering, so what the site put on it stays there. It can no longer reach the site.</p>}
      <p className="mt-2 text-small text-text-muted">It stays in the fleet with no site, until you disconnect it. Every fleet admin sees this under Activity.</p>
    </ConfirmDialog>
  )
}

// What projects left on one of a site's last two machines is the only copy on another one until this one has left, so it
// is never cleared (host/src/cluster/leaving.ts). It stays with the folder it is in, the kept backups among it.
const COPIES_STAY = "If this leaves the site with one machine, any copies of projects' files on it stay, with the site's encrypted backups, until you uninstall Agenthix there."

/** A Computer as a fleet admin tells it from others. */
export const computerName = ({ project, person }: OnIt) => (project ? `${project}${person ? `, for ${person}` : ''}` : 'One that HQ did not name')

type Read = { kept?: Kept; error?: unknown }

function useKept(fingerprint: string | null): { read: Read; again: () => void } {
  const [read, setRead] = useState<Read>({})
  const [times, setTimes] = useState(0)
  useEffect(() => {
    setRead({})
    if (!fingerprint) return
    const ended = new AbortController()
    apiRead<Kept>(`/hosts/${fingerprint}/projects-kept`, ended.signal)
      .then(kept => { if (!ended.signal.aborted) setRead({ kept }) })
      .catch((error: unknown) => { if (!ended.signal.aborted) setRead({ error }) })
    return () => ended.abort()
  }, [fingerprint, times])
  return { read, again: () => setTimes(n => n + 1) }
}

function GoesFirst({ name, read, again }: { name: string; read: Read; again: () => void }) {
  if (read.error) return <div className="mt-2"><ReadFailure what="What is on it" retry={again} because={becauseOf(read.error)} /></div>
  if (!read.kept) return <p className="mt-2 text-text-secondary">Reading what is on it…</p>
  return <><Projects {...read.kept} />{!!read.kept.older?.length && <p className="mt-2">The older copies of projects on it stay there. Nothing deletes them.</p>}<Computers name={name} computers={read.kept.computers ?? []} /></>
}

const WHILE_IT_MOVES = 'Each project is locked while it moves, one after the other. Agents at work get ten minutes to finish, then they are stopped. What they had written stays. Tasks start again by themselves, and in a conversation people ask again.'

function Projects({ count, names, projects }: Kept) {
  if (!count) return <p className="mt-2">No project needs to move.</p>
  if (projects) return <div className="mt-2"><p>These projects move first:</p><Sizes projects={projects} /><p>{WHILE_IT_MOVES}</p></div>
  const shown = names.slice(0, SHOWN)
  const more = count - shown.length
  return (
    <div className="mt-2">
      <p>{count === 1 ? 'One project moves' : `${count} projects move`} to the site's other machines first:</p>
      <ul className="my-1 list-disc pl-5 text-small">
        {shown.map((n, i) => <li key={i}>{n}</li>)}
        {more > 0 && <li>{shown.length ? `and ${more} more` : `${more} whose ${more === 1 ? 'name' : 'names'} HQ did not give`}</li>}
      </ul>
      <p>{WHILE_IT_MOVES} If the other machines don't have the space, it stays, and its page says so.</p>
    </div>
  )
}

function Sizes({ projects }: { projects: Goes[] }) {
  const shown = projects.slice(0, SHOWN)
  const more = projects.length - shown.length
  return (
    <ul className="my-1 list-disc pl-5 text-small">
      {shown.map(({ name, bytes, to }, i) => <li key={i}>{name ?? 'One that HQ did not name'}, {sizeWords(bytes)}{to && `, moves to ${to}`}</li>)}
      {more > 0 && <li>and {more} more</li>}
    </ul>
  )
}

/** Refused before anything is locked, with the space that is needed and what there is. */
function NoRoom({ name, projects, others, onClose }: { name: string; projects: Goes[]; others: NonNullable<Kept['others']>; onClose: () => void }) {
  const free = others.flatMap(o => (o.freeBytes === null ? [] : [`${o.name} has ${sizeWords(o.freeBytes)} free`]))
  const needs = projects.reduce((n, p) => n + p.bytes, 0)
  return (
    <Modal open onClose={onClose} title={`${name} can't be removed yet`}>
      <div className="text-body text-text-primary">
        <p>The projects on it don't all fit on the site's other machines. They need {sizeWords(needs)} for their files, and up to as much again for their backups:</p>
        <Sizes projects={projects} />
        {free.length > 0 && <p className="mt-2">{free.length > 1 ? `${free.slice(0, -1).join(', ')} and ${free.at(-1)}` : free[0]}. Each keeps a fifth of its disk free.</p>}
        <p className="mt-2">Free some space, or add a machine. Nothing was locked or moved.</p>
      </div>
      <div className="mt-5 flex justify-end"><Button variant="secondary" onClick={onClose}>Close</Button></div>
    </Modal>
  )
}

function Computers({ name, computers }: { name: string; computers: OnIt[] }) {
  if (!computers.length) return null
  const one = computers.length === 1
  return (
    <div className="mt-2">
      <p>{one ? 'One Computer is on it:' : `${computers.length} Computers are on it:`}</p>
      <ul className="my-1 list-disc pl-5 text-small">
        {computers.map((c, i) => <li key={i}>{computerName(c)}</li>)}
      </ul>
      <p>{one ? 'It ends' : 'They end'}, and agents at work there stop. {one ? 'Its' : 'Their'} work in Git workspaces is pushed to {one ? 'its project' : 'their projects'} first. Anything else on {one ? 'it' : 'them'} is lost. If the work can't be pushed, {name} stays in the site and its page says so.</p>
    </div>
  )
}
