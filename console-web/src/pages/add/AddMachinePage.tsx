import { useMemo, useState } from 'react'
import { Button } from '@agenthix/ui/primitives'
import { Card, HowThisWorks, Notice, NOTIFY_HINT, NotifyChoice, PageHeading } from '../../components'
import { api } from '../../api/client'
import { pressFailure, type PressFailure } from '../../api/pressFailure'
import { navigate } from '../../router'
import { sitePath } from '../../shell/menu'
import { cardName } from '../dashboard/words'
import { useHost, useHostRead } from '../site/useHost'
import { JoinFlow, type JoinFlowWords } from './JoinFlow'
import { MACHINE_STEPS, type OpenedJoin } from './joinWords'

const NEEDS = "It needs Linux with kernel 6.12 or later, the same type of processor as the site's other machines (x86-64 or ARM64), and a network on which it and they reach each other. " +
  'It is checked before anything changes on it.'

const wordsFor = (site: string, back: string): JoinFlowWords => ({
  title: `Add a machine to ${site}`, help: { topic: 'add-a-site', section: 'add-a-machine-to-a-site' }, steps: MACHINE_STEPS, needs: NEEDS, back,
  afterConfirming: machine => <>
    Then {machine} is checked, and joins {site} over an encrypted link. It gets no site of its own. This can take a few minutes, while it
    fetches what agents run in.
  </>,
  working: `Confirmed. The machine is joining ${site}…`,
  notAdded: 'The machine was not added',
  done: () => `The machine is part of ${site}.`,
  doneBody: () => <div className="mt-3"><Button variant="secondary" onClick={() => navigate(back)}>Back to {site}</Button></div>,
})

/** *Add a machine to this Site* (board B): the steps of *Add a site*, for a machine that joins a site there is. */
export function AddMachinePage({ fingerprint, pollMs }: { fingerprint: string; pollMs?: number }) {
  const state = useHost(fingerprint)
  const read = useHostRead(state, 'The site')
  const host = state.phase === 'loading' ? null : state.host
  const [opened, setOpened] = useState<{ join: OpenedJoin; at: Date } | null>(null)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<PressFailure | null>(null)
  const [notify, setNotify] = useState(true)
  const site = host ? cardName(host) : ''
  const words = useMemo(() => wordsFor(site, sitePath(fingerprint)), [site, fingerprint])

  const open = () => {
    setOpening(true)
    setError(null)
    api<OpenedJoin>('/joins', { method: 'POST', body: { addTo: fingerprint, notify } })
      .then(join => setOpened({ join, at: new Date() }))
      .catch((err: unknown) => setError(pressFailure('No code was made', err, open)))
      .finally(() => setOpening(false))
  }

  if (read.failedWithoutData) return <><PageHeading title="Add a machine" />{read.nudge}</>
  if (!host) return null
  if (opened) return <JoinFlow words={words} opened={opened} again={() => { setOpened(null); open() }} pollMs={pollMs} />
  return (
    <>
      <PageHeading title={words.title} help={<HowThisWorks {...words.help} />} />
      {error && <Notice kind="alert" title={error.title} retry={error.retry}>{error.text}</Notice>}
      <Card className="flex max-w-2xl flex-col gap-2">
        <p className="text-small text-text-secondary">You get a one-time code to connect the machine with. {NEEDS}</p>
        <NotifyChoice checked={notify} onChange={setNotify} hint={NOTIFY_HINT} />
        <div className="flex gap-2">
          <Button variant="primary" disabled={opening} onClick={open}>Continue</Button>
          <Button variant="secondary" onClick={() => navigate(words.back)}>Cancel</Button>
        </div>
      </Card>
    </>
  )
}
