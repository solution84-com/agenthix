import { useState } from 'react'
import { Button } from '@agenthix/ui/primitives'
import { Card, HowThisWorks, HqLink, Notice, NOTIFY_HINT, NotifyChoice, PageHeading } from '../../components'
import { api } from '../../api/client'
import { pressFailure, type PressFailure } from '../../api/pressFailure'
import { navigate } from '../../router'
import { JoinFlow, type JoinFlowWords } from './JoinFlow'
import type { OpenedJoin } from './joinWords'

const NEW_SITE: JoinFlowWords = {
  title: 'Add a site', help: { topic: 'add-a-site' }, back: '/', names: true,
  afterConfirming: () => <>Then the Fleet Console and the machine remember each other. The machine dials out to HQ, and its site is started on it.</>,
  working: 'Confirmed. The site is being started…',
  notAdded: 'The site was not added',
  done: p => `Confirmed. ${p.siteName} is connected.`,
  doneBody: address => (
    <>
      <p className="mt-3 max-w-2xl text-small text-text-secondary">
        The site on it has started and takes part in HQ. Organisation admins see it, read-only,
        under Where work runs in HQ. You can leave this page.
      </p>
      <div className="mt-3 flex gap-2">
        {address && <HqLink address={address} path="/settings">Open Where work runs in HQ ↗</HqLink>}
        <Button variant="secondary" onClick={() => navigate('/')}>Back to the dashboard</Button>
      </div>
    </>
  ),
}

/** *Add a site* (board *Add a site*, spec §6): first what is being added, then a new site's code and its machine. */
export function AddSitePage({ pollMs }: { pollMs?: number }) {
  const [opened, setOpened] = useState<{ join: OpenedJoin; at: Date } | null>(null)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<PressFailure | null>(null)
  const [notify, setNotify] = useState(true)

  const open = () => {
    setOpening(true)
    setError(null)
    api<OpenedJoin>('/joins', { method: 'POST', body: { notify } })
      .then(join => setOpened({ join, at: new Date() }))
      .catch((err: unknown) => setError(pressFailure('No code was made', err, open)))
      .finally(() => setOpening(false))
  }

  if (opened) return <JoinFlow words={NEW_SITE} opened={opened} again={() => { setOpened(null); open() }} pollMs={pollMs} />
  return (
    <>
      <PageHeading title="Add a site" help={<HowThisWorks topic="add-a-site" />} />
      <h2 className="mb-2.5 text-micro font-semibold uppercase tracking-[.06em] text-text-muted">What are you adding?</h2>
      {error && <Notice kind="alert" title={error.title} retry={error.retry}>{error.text}</Notice>}
      <div className="grid max-w-3xl grid-cols-1 gap-3 sm:grid-cols-2">
        <Card className="flex flex-col gap-2">
          <h3 className="text-h3 font-semibold text-text-primary">A new site</h3>
          <p className="flex-1 text-small text-text-secondary">On a machine that runs none yet. You get a one-time code to connect it with.</p>
          <NotifyChoice checked={notify} onChange={setNotify} hint={NOTIFY_HINT} />
          <div><Button variant="primary" disabled={opening} onClick={open}>Continue</Button></div>
        </Card>
        <Card className="flex flex-col gap-2">
          <h3 className="text-h3 font-semibold text-text-primary">Restore from a backup</h3>
          <p className="flex-1 text-small text-text-secondary">A site whose machine was lost, brought back on a new machine from its backup. You need the backup and its key.</p>
          <div><Button variant="secondary" onClick={() => navigate('/fleet/add/restore')}>Restore from a backup…</Button></div>
        </Card>
      </div>
    </>
  )
}
