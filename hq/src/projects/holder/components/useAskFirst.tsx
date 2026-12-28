import { useState, type ReactNode } from 'react'
import { keepFocus } from '../../../shared/keepFocus'
import { ConfirmDialog } from '@agenthix/ui/primitives'
import { connectedAgentName, reportedAtText, type ConnectedAgent } from '@agenthix/ui/tasks'

type Held = { key?: string; connectedAgent?: ConnectedAgent | null }
type Asked = { tasks: Held[]; to: string; go: () => void }

const LISTED = 5

const running = (t: Held) => t.connectedAgent?.report?.state === 'RUNNING'

/**
 * Giving a task to one of the project's agents asks first while its connected agent last said it was running (Home and Questions spec,
 * R4): Agenthix can't stop that one, so both would do the same work.
 */
export function useAskFirst(): { askFirst: (tasks: Held[], to: string | null, go: () => void) => void; dialog: ReactNode } {
  const [asked, setAsked] = useState<Asked | null>(null)
  return {
    /** `to`: the agent's name; null for none, which starts nobody. */
    askFirst: (tasks, to, go) => {
      keepFocus()
      const still = tasks.filter(running)
      if (to === null || still.length === 0) return go()
      setAsked({ tasks: still, to, go })
    },
    dialog: asked && (
      <ConfirmDialog
        open title={`Give ${asked.tasks[0].key ? 'these tasks' : 'it'} to ${asked.to}?`} confirmLabel={`Give to ${asked.to}`}
        onCancel={() => setAsked(null)} onConfirm={() => { setAsked(null); asked.go() }}
      >
        <ul className="space-y-1">
          {asked.tasks.slice(0, LISTED).map((t, i) => (
            <li key={t.key ?? i}>{t.key && `${t.key}: `}{connectedAgentName(t.connectedAgent!)}, last said it was running {reportedAtText(t.connectedAgent!.report!.at, new Date())}.</li>
          ))}
          {asked.tasks.length > LISTED && <li>And {asked.tasks.length - LISTED} more.</li>}
        </ul>
        <p className="mt-3">Agenthix can’t stop a connected agent, so two may do the same work. Stop it where it runs first.</p>
      </ConfirmDialog>
    ),
  }
}
