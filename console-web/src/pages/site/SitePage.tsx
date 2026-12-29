import { useState, type ReactNode } from 'react'
import { Button, Modal, StatePill, useAttention } from '@agenthix/ui/primitives'
import { FactGroup, PageHeading } from '../../components'
import { Link, navigate } from '../../router'
import { sitePath } from '../../shell/menu'
import { useShellPanel } from '../../shell/useShellPanel'
import { siteTag } from '../dashboard/dashboardWords'
import type { FleetHost } from '../dashboard/types'
import { cardName, describeHost, describeSite, runsSite, whenIs } from '../dashboard/words'
import { FailingBackups } from '../backups/FailingBackups'
import { useFeature } from '../../features/features'
import { DisconnectModal } from './DisconnectModal'
import { LivePreviewsSection } from './LivePreviewsSection'
import { NotifySetting } from './NotifySetting'
import { BackupsCard, HealthCard, NotifyCard, ProtectionsCard, RunsCard, SystemCard, VersionCard } from './SiteCards'
import { lockOf, lockRefusal, lockWords } from './locked'
import { LockedSection } from './LockedSection'
import { LostMachine } from './LostMachine'
import { KeepMachine, leavingWords } from './MachineLeaving'
import { UnsavedWork } from './UnsavedWork'
import { MachineKeeps, OlderCopies, useMachineKeeps } from './MachineKeeps'
import { MachinesSection } from './MachinesSection'
import { ProjectsMoving } from './ProjectsMoving'
import { RemoveMachineModal } from './RemoveMachineModal'
import { RenameModal } from './RenameModal'
import { useHost, useHostRead, type Around } from './useHost'

/**
 * A site's page (board *Proposal*, 1 and 8; board B of its machines): by its own name, tagged *Site* or *HQ's site*, every action a
 * button in the header; then the site, its machines, then the one it was
 * made on. A machine that joined a site has this page too, with no site's cards. HQ's own site has this same page, and no page here
 * says anything of HQ itself — that is HQ's page.
 */
export function SitePage({ fingerprint }: { fingerprint: string }) {
  const state = useHost(fingerprint)
  const read = useHostRead(state, 'The site')
  const host = state.phase === 'loading' ? null : state.host

  if (read.failedWithoutData) {
    return (
      <>
        <PageHeading title={state.phase === 'failed' && state.missing ? 'Site not found' : 'The site could not be read'} />
        {read.nudge}
      </>
    )
  }
  if (!host) return null
  const now = state.phase === 'ready' ? state.readAt : state.phase === 'failed' ? state.readAt ?? new Date() : new Date()
  return <SiteView host={host} around={state.phase === 'loading' ? undefined : state.around} now={now} meta={read.nudge} refresh={state.refresh} />
}

function SiteView({ host, around = { members: [], first: null }, now, meta, refresh }: { host: FleetHost; around?: Around; now: Date; meta: ReactNode; refresh: () => void }) {
  // The live preview's section only while hq says it is on (adr-0172); the Fleet Console's server refuses it otherwise.
  const livePreviews = useFeature('livePreview')
  const [dialog, setDialog] = useState<'disconnect' | 'notify' | 'remove' | 'rename' | null>(null)
  const { members, first } = around
  const removal = useAttention()
  const words = describeSite(host, members, now)
  const site = runsSite(host)
  const member = !!host.memberOf
  const leaving = member ? leavingWords(host, first ?? { siteName: 'its site' }, now) : null
  const f = host.figures
  const go = (to: string) => () => navigate(`${sitePath(host.fingerprint)}/${to}`)
  const lock = member ? first?.lock ?? null : lockOf(host)
  const locked = lockRefusal(lock)
  const { openMaintenance } = useShellPanel()
  const keeps = useMachineKeeps(member && host.online ? host.fingerprint : null)
  const aboutFigures = !f
    ? 'Waiting for its first figures.'
    : !host.online ? `These figures are from ${host.figuresAt ? whenIs(host.figuresAt, now) : 'earlier'}. ${words.sentence}` : null

  // One door to its maintenance, which knows the site and leaves what to do to the person. HQ's own site goes wherever
  // HQ goes, and is always watched: no notify setting, no disconnect of its own.
  const buttons: ReactNode[] = []
  if (site) {
    buttons.push(
      <Button key="maintenance" variant="secondary" refusal={lock?.stuck ? undefined : locked} onClick={() => openMaintenance(host.fingerprint)}>Plan maintenance…</Button>,
      <Button key="backup" variant="secondary" refusal={locked} onClick={go('backups')}>Back up now</Button>,
      <Button key="rename" variant="secondary" refusal={locked} onClick={() => setDialog('rename')}>Rename…</Button>,
    )
  }
  if (!host.hqMachine) {
    buttons.push(
      <Button key="notify" variant="secondary" onClick={() => setDialog('notify')}>Notify…</Button>,
      // Its site gives it up first; then it can be disconnected.
      member && !host.staying && !host.leaving?.neverJoined && (host.leaving || host.couldNotLeave) && <KeepMachine key="keep" host={host} site={first?.siteName ?? 'its site'} refusal={locked} onKept={refresh} onOut={removal.show} />,
      member ? !host.leaving && <Button key="remove" variant="danger" refusal={locked} onClick={() => setDialog('remove')}>{host.couldNotLeave ? 'Try again…' : 'Remove from the site…'}</Button>
        : <Button key="disconnect" variant="danger" onClick={() => setDialog('disconnect')}>{host.leftByItself ? 'Remove from the list…' : 'Disconnect…'}</Button>,
    )
  }

  return (
    <>
      <PageHeading
        title={cardName(host)}
        badges={<>
          {(site || member) && <span className="rounded-md bg-chip px-2 py-0.5 text-micro font-semibold uppercase tracking-[.06em] text-text-secondary">{siteTag(host)}</span>}
          <StatePill tone={words.tone}>{words.label}</StatePill>
        </>}
        lede={[
          `${words.state === 'healthy' ? words.sentence.replace(/\.$/, '') : words.label} · connected since ${whenIs(host.connectedAt, now)}`,
          words.state === 'left' || (!site && !member) || words.sentence !== describeHost(host, now).sentence ? words.sentence : null,
          aboutFigures,
        ].filter(Boolean).join(' · ')}
        meta={meta}
      />
      {buttons.length > 0 && <div className="mb-4 flex flex-wrap gap-2">{buttons}</div>}
      {site && <RenameModal host={host} open={dialog === 'rename'} onClose={() => setDialog(null)} onRenamed={refresh} />}
      {!host.hqMachine && (
        <>
          {member && <RemoveMachineModal host={host} first={first} open={dialog === 'remove'} onClose={() => setDialog(null)} onLeaving={refresh} onFailed={removal.show} />}
          <DisconnectModal host={host} open={dialog === 'disconnect'} onClose={() => setDialog(null)} />
          <Modal open={dialog === 'notify'} onClose={() => setDialog(null)} title={`Notify about ${host.machineName}`}>
            <NotifySetting host={host} onChanged={refresh} />
            <div className="flex justify-end"><Button variant="secondary" onClick={() => setDialog(null)}>Done</Button></div>
          </Modal>
        </>
      )}

      <LockedSection host={host} now={now} onChanged={refresh} />
      {member && first?.lock && (
        <p className="mb-4 text-small text-text-primary">
          Its site is locked{lockWords(first.lock, now).since.replace(/^Locked/, '')} {first.lock.stuck ? <>That needs attention on <Link to={sitePath(first.fingerprint)} className="font-medium text-accent hover:underline">the site's page</Link>.</> : lockWords(first.lock, now).why}
        </p>
      )}

      {member && first && (
        <p className="mb-4 text-small text-text-secondary">
          One of the machines of <Link to={sitePath(first.fingerprint)} className="font-medium text-accent hover:underline">{first.siteName}</Link>, whose page has its runs, version and backups.
          {host.online && <MachineKeeps on={keeps} />}
        </p>
      )}

      {member && keeps && <OlderCopies name={host.machineName} older={keeps.older} now={now} />}

      {leaving && <p role="status" className={`${host.unsaved?.length ? 'mb-1' : 'mb-4'} text-small text-text-primary`}>{leaving}</p>}
      {!!host.unsaved?.length && <UnsavedWork host={host} unsaved={host.unsaved} first={first} refusal={locked} onLeaving={refresh} onFailed={removal.show} />}
      {member && <ProjectsMoving host={host} now={now} />}
      {removal.dialog}

      {(member ? [host] : members).filter(m => !m.online).map(m => <LostMachine key={m.fingerprint} host={m} now={now} refusal={locked} />)}

      {words.state === 'empty' && (
        <p className="mb-4 text-small text-text-secondary">
          To run a site of its own here, disconnect this machine, then add it again with <i>Add a site</i>: its machine admin connects it with the new code.
          To move a site here instead, choose this machine when you plan that site's <i>Move</i>.
        </p>
      )}

      <FailingBackups host={host} now={now} />

      {site && (
        <FactGroup tag="The site" aside="what HQ uses, and what moves with it">
          <RunsCard host={host} machines={members.length + 1} />
          <VersionCard host={host} target="site" now={now} />
          <BackupsCard host={host} members={members} now={now} backupsTo={`${sitePath(host.fingerprint)}/backups`} />
        </FactGroup>
      )}
      {site && <MachinesSection host={host} members={members} now={now} onChanged={refresh} />}
      {livePreviews && site && host.siteRegistered && host.online && <LivePreviewsSection host={host} now={now} />}
      {f && (
        <FactGroup tag="The machine" name={members.length ? host.machineName : undefined} aside="what stays with the hardware" tinted>
          <HealthCard figures={f} copiesBytes={host.agents?.copiesBytes} />
          <ProtectionsCard figures={f} now={now} />
          <SystemCard figures={f} now={now} />
          <NotifyCard host={host} />
        </FactGroup>
      )}
    </>
  )
}
