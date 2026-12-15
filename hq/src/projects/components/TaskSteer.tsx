import { useEffect, useState, type ReactNode } from 'react'
import { Send } from 'lucide-react'
import { useQuery, useAction, getTaskSteer, steerTaskRun } from 'wasp/client/operations'
import { Button, Textarea } from '@agenthix/ui/primitives'
import { isFinal, Nudge, toast } from '@agenthix/ui/attention'
import type { Attention } from '../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../shared/failureWords'
import { clockText } from './taskPageState'
import { ACTION } from './TaskPageActions'
import { useKeepWords } from '../../shared/keptWords/KeptWords'
import { randomId } from '../../shared/randomId'

/**
 * What the task page draws for Steer: the button beside Stop, the box it opens (or, closed, the viewer's own last
 * steer of this run), the phone menu's item, and whether the box is open (Stop is outlined then).
 */
export type TaskSteer = { button: ReactNode; box: ReactNode; open: (() => void) | null; boxOpen: boolean }

/**
 * Steer on a task's page (collaboration, someone else's run): beside Stop while a run is going, only where the viewer
 * may steer and the run's harness takes a message (`getTaskSteer`). It opens a box under the header; Send puts the
 * message into the run. Sent, the box closes and a toast says so (the line is in the task's conversation, not here);
 * refused, the attention dialog gives hq's reason and the words stay in the box.
 */
export function useTaskSteer(input: {
  taskId: string; going: boolean; agentName: string; startedBy: string | null; show: (a: Attention) => void
}): TaskSteer {
  const { taskId, going, agentName, startedBy, show } = input
  const { data, refetch } = useQuery(getTaskSteer, going ? { taskId } : undefined, { enabled: going })
  const steer = useAction(steerTaskRun)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  // One id per message as written, so Try again after a site that did not answer cannot steer twice.
  const [draftId, setDraftId] = useState(() => randomId())
  const offered = going && data?.offered === true
  useKeepWords('steer', `A message to ${agentName}`, open ? text : null)
  // The run ended, or is no longer theirs to steer, under what they are writing: it stays, to copy.
  const cutOff = !offered && open && text.trim() !== ''
  useEffect(() => { if (!offered && !cutOff) setOpen(false) }, [offered, cutOff])
  if (!offered && !cutOff) return { button: null, box: null, open: null, boxOpen: false }

  const send = async () => {
    const words = text.trim()
    if (!words || sending) return
    setSending(true)
    try {
      await steer({ taskId, text: words, clientMessageId: draftId })
      setText('')
      setDraftId(randomId())
      setOpen(false)
      toast(`Sent to ${agentName}`)
      void refetch()
    } catch (e) {
      // A refusal (no run going, a harness that takes none) is not tried again; a site that did not answer may be.
      show({ title: `Your message didn’t reach ${agentName}`, text: pressFailureWords(e, 'That did not work.'), ...(isFinal(e) ? {} : { retry: () => void send() }) })
    } finally {
      setSending(false)
    }
  }

  const button = (
    <Button variant="secondary" className={`${ACTION} aria-expanded:bg-selected`} aria-expanded={open} onClick={() => setOpen(o => !o)}>
      Steer
    </Button>
  )
  const box = open ? (
    <section aria-label={`Steer ${agentName}`} className="mb-4 space-y-2">
      <div className="flex items-end gap-2 max-sm:flex-col max-sm:items-stretch">
        <Textarea
          aria-label={`Message to ${agentName}`} rows={2} value={text} autoFocus placeholder={`Tell ${agentName} what to change`}
          onChange={e => { setText(e.target.value); setDraftId(randomId()) }}
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send() } }}
        />
        <Button className="shrink-0 whitespace-nowrap" leadingIcon={<Send size={14} aria-hidden />} disabled={!text.trim() || sending} onClick={() => void send()}>
          Send to {agentName}
        </Button>
      </div>
      {cutOff
        ? <Nudge place="meta" action={{ label: 'Cancel', onClick: () => { setText(''); setOpen(false) } }}>The run is over, so this can’t reach {agentName}. What you wrote stays here until you cancel.</Nudge>
        : <p className="text-small text-text-muted">{steerCaption(agentName, startedBy)}</p>}
    </section>
  ) : data?.yours ? <YourSteer at={data.yours.at} text={data.yours.text} /> : null
  return cutOff ? { button: null, box, open: null, boxOpen: true } : { button, box, open: () => setOpen(true), boxOpen: open }
}

/** "You steered at 10:42: “Skip the payment tests”": the viewer's own last steer of the run going, in their words. */
function YourSteer({ at, text }: { at: string; text: string }) {
  return (
    <p data-testid="your-steer" className="mb-4 text-small text-text-secondary">
      <span className="font-medium text-text-primary">You steered</span> at {clockText(at)}: “{text}”
    </p>
  )
}

/** "Kernel reads it before its next step. The run stays Mia’s; your steer is recorded under your name." */
export function steerCaption(agentName: string, startedBy: string | null): string {
  const whose = startedBy ? ` The run stays ${startedBy}’s;` : ''
  return `${agentName} reads it before its next step.${whose}${whose ? ' your' : ' Your'} steer is recorded under your name.`
}
