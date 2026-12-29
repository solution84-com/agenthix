import { useState } from 'react'
import { useQuery, useAction, getProjectComputers, getComputersHere, startComputer } from 'wasp/client/operations'
import { Button, EmptyState, GroupHeading, type Refusal } from '@agenthix/ui/primitives'
import { Nudge, useBackgroundRead } from '@agenthix/ui/attention'
import { agoText } from '../../projects/workroom/workroomWords'
import type { ComputersHere, ProjectComputers } from '../operations'
import { ComputerRow } from './ComputerRow'
import { StartComputerDialog } from './StartComputerDialog'
import { usePress } from './usePress'
import { endWords } from './computerWords'

const REFRESH_MS = 5_000

const NOT_HERE: Partial<Record<ComputersHere, string>> = {
  none: "None of this project's site's machines can run them. Your fleet admin can add one.",
  small: "The machines of this project's site are too small for one. Your fleet admin can add a larger one.",
}

function whyNot(data: ProjectComputers, here: ComputersHere | undefined): Refusal | undefined {
  const title = 'A Computer can\'t be started'
  if (!data.on) return { title, reason: 'Computers are off in this organisation. An organisation admin can turn them on.' }
  if (!data.mayWork) return { title, reason: 'This project is closed.' }
  if (here && NOT_HERE[here]) return { title, reason: NOT_HERE[here] }
  if (data.computers.length >= data.most) return { title, reason: `This project may have ${data.most} at once. Agents share those there are.` }
  return undefined
}

/** A project's Computers (screens A): each with its state, what may be done about it, and how the last ones ended. */
export function ComputersTool({ projectId }: { projectId: string }) {
  const query = useQuery(getProjectComputers, { projectId }, { refetchInterval: REFRESH_MS })
  const { data } = query
  const read = useBackgroundRead(query, { what: "This project's Computers", pollMs: REFRESH_MS })
  const { data: site } = useQuery(getComputersHere, { projectId })
  const start = useAction(startComputer)
  const { busy, press, failure } = usePress()
  const [choosing, setChoosing] = useState(false)
  const begin = (environment?: string) => void press('No Computer was started', () => start({ projectId, ...(environment ? { environment } : {}) }))

  if (!data) return read.failedWithoutData ? read.nudge : <p className="px-4 py-6 text-small text-text-muted">Loading…</p>
  const refusal = whyNot(data, site?.here)
  const notHere = site && data.on ? NOT_HERE[site.here] : undefined
  const inLine = data.computers.filter(c => c.state === 'WAITING').length
  const now = Date.now()

  return (
    <div className="max-w-2xl space-y-4 p-4">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 text-small text-text-secondary">
            <p>Isolated machines where this project's agents build, run and test its apps.</p>
            <p>{data.computers.length} of {data.most} in use{inLine > 0 ? `, ${inLine} of them in line` : ''}.</p>
          </div>
          <Button onClick={() => (data.environments.length > 1 ? setChoosing(true) : begin())} disabled={busy} refusal={refusal}>Start a Computer</Button>
        </div>
        {/* Its line is kept, so nothing under it moves when it comes. */}
        {read.nudge ?? <Nudge place="meta" reserve />}
      </div>
      {failure}
      {choosing && (
        <StartComputerDialog environments={data.environments} onClose={() => setChoosing(false)}
          onStart={(environment) => { setChoosing(false); begin(environment) }} />
      )}
      {data.computers.length === 0 ? (
        <EmptyState
          variant="inline"
          title={notHere ? "Computers aren't available yet." : 'No Computer is running.'}
          hint={notHere ?? 'An agent asks for one when its work needs an app running, and you can start one for it.'}
        />
      ) : (
        <ul className="space-y-2">
          {data.computers.map((c, i) => <ComputerRow key={c.id} computer={c} number={i + 1} now={now} mayWork={data.mayWork} mayEndAnyway={data.mayEndAnyway} />)}
        </ul>
      )}
      {data.ended.length > 0 && (
        <section>
          <GroupHeading className="mb-1">Ended in the last day</GroupHeading>
          <ul className="space-y-1">
            {data.ended.map(c => (
              <li key={c.id} className="text-small text-text-secondary">
                <span className="text-text-muted">{agoText(new Date(c.at).toISOString(), new Date(now))}</span> · {endWords(c)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
