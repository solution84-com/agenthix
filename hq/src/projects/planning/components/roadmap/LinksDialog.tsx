import { Link } from 'react-router'
import { FOCUS_RING, Modal } from '@agenthix/ui/primitives'
import type { TaskLink } from '../../flow'
import { taskHref } from '../links'

const named = (t: TaskLink['waits']) => (
  <Link to={taskHref(t.key)} className={`rounded text-text-primary hover:underline ${FOCUS_RING}`}>{t.title} <span className="text-text-muted">{t.key}</span></Link>
)

/** The links one line stands for (RD8a), each between the two tasks someone linked; of very many the first are listed, and the rest a number. */
export function LinksDialog({ from, to, links, count, onClose }: { from: string; to: string; links: readonly TaskLink[]; count: number; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={`${count} links`} maxWidth="max-w-lg" closeLabel="Close" bounded>
      <p className="mb-2 text-small text-text-secondary">{to} waits for {from}</p>
      <ul className="divide-y divide-border-subtle">
        {links.map(l => <li key={`${l.waits.key}-${l.on.key}`} className="py-2.5 text-body text-text-secondary wrap-anywhere">{named(l.waits)} waits for {named(l.on)}</li>)}
      </ul>
      {count > links.length && <p className="border-t border-border-subtle pt-2.5 text-body text-text-muted">and {count - links.length} more</p>}
    </Modal>
  )
}
