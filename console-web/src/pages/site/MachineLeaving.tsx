import { useState } from 'react'
import { Button, useAttention, type Refusal } from '@agenthix/ui/primitives'
import { api } from '../../api/client'
import { pressFailure, type PressFailure } from '../../api/pressFailure'
import type { FleetHost } from '../dashboard/types'
import { unconfirmedSince, whenIs } from '../dashboard/words'

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

const WAITS = { run: "an agent's run on it ends", workflow: 'a workflow on it ends', preview: 'its live preview is stopped', branch: 'the files of its last run are back' }
const movingWords = ({ project, waitsFor }: NonNullable<NonNullable<FleetHost['leaving']>['moving']>): string =>
  (waitsFor ? ` ${project ?? 'The next one'} waits until ${WAITS[waitsFor]}.` : project ? ` ${project} is moving now.` : '')

/** How far a machine is with leaving its site, or why it did not; null for one that is to stay, once its site has said so. */
export function leavingWords(host: Pick<FleetHost, 'leaving' | 'staying' | 'couldNotLeave'>, { siteName: site, machineName }: { siteName: string; machineName?: string }, now: Date): string | null {
  const { leaving, staying, couldNotLeave } = host
  const since = unconfirmedSince(host, now)
  const problem = (staying ?? leaving)?.problem
  const again = [
    since && !problem && `${site} has not answered since ${whenIs(since, now)}.`, problem && `The last time, it said: ${problem}`, 'It is asked again by itself.',
    since && !problem && machineName && `If that goes on, check that ${machineName} is running and connected to HQ.`,
  ].filter(Boolean).join(' ')
  const why = couldNotLeave ? `It wasn't removed from ${site}. ${couldNotLeave}` : null
  if (staying) return [why, `It is to stay in ${site}, which has not confirmed that yet. ${again}`].filter(Boolean).join(' ')
  if (!leaving) return why
  if (leaving.neverJoined) return `It did not finish joining ${site}, and is taken out again.${since || problem ? ` ${again}` : ''}`
  if (since || problem) return `How far it is with leaving ${site} is not known. ${again}`
  if (leaving.answered === false) return `It is to leave ${site}, which has not said yet how far it is.`
  const waits = leaving.projects ? `${count(leaving.projects, 'project')} still to move to its other machines.${leaving.moving && !leaving.its?.length ? movingWords(leaving.moving) : ''}`
    : leaving.oldCopies ? `Its projects have moved. ${leaving.oldCopies === 1 ? 'An old copy is' : `${leaving.oldCopies} old copies are`} still being removed from it.`
    : leaving.computers && leaving.hqAway ? "HQ isn't reached, so the Computers on it can't save their work yet. It leaves once they have."
    : leaving.computers ? `${leaving.computers === 1 ? 'A Computer on it saves its' : `${leaving.computers} Computers on it save their`} work before it goes.`
    : leaving.runs ? `Waiting for ${count(leaving.runs, 'run')} on it to end, for ten minutes at most.`
    : leaving.backingUp ? `Nothing is left on it. ${site} is backed up before it goes.` : 'It is nearly out.'
  return `It is leaving ${site}. ${waits}`
}

/** While it leaves, in place of *Remove from the site…*; beside that once it could not, to leave it at that. */
export function KeepMachine({ host, site, refusal, onKept, onOut }: {
  host: FleetHost
  refusal?: Refusal
  site: string
  onKept: () => void
  /** Said by the page, since what it reads next takes this away. */
  onOut: (said: PressFailure) => void
}) {
  const [busy, setBusy] = useState(false)
  const attention = useAttention()
  const keep = () => {
    setBusy(true)
    api<object>(`/hosts/${host.fingerprint}/stay-in-site`, { method: 'POST', body: { membershipId: host.membershipId } })
      .then((answer) => {
        if ('out' in answer) onOut({ title: `${host.machineName} is out of ${site} already`, text: 'It went before it could be kept. To have it back, disconnect it, then add it to the site again.' })
        onKept()
      })
      .catch((err: unknown) => attention.show(pressFailure(host.leaving ? `${host.machineName} is still leaving` : `${host.machineName} is still marked as not removed`, err, keep, {
        title: `It is not known whether ${host.machineName} stays`, text: 'Try again to be sure that it does.',
      })))
      .finally(() => setBusy(false))
  }
  return <>
    <Button variant="secondary" disabled={busy} refusal={refusal} onClick={keep}>Keep it in the site</Button>
    {attention.dialog}
  </>
}
