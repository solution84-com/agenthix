import { useState, type ReactNode } from 'react'
import type { CommentPart, CommentView } from '@agenthix/core'
import { ConfirmDialog } from '@agenthix/ui/primitives'
import { Nudge } from '@agenthix/ui/attention'
import type { FileCommentsResult } from '../reading'
import type { useCommentActions } from '../hooks/useCommentActions'
import type { CommentPeople } from '../hooks/useCommentPeople'
import { AddCommentForm } from './AddCommentForm'
import type { CommentMention } from './CommentMention'
import { CommentRow, type CommentMenuActions } from './CommentRow'
import { CommentsEmpty, CommentsTabs, type CommentsTab } from './CommentsPanel'
import { CommentThread } from './CommentThread'

type Actions = ReturnType<typeof useCommentActions>

/** What the file now is, said in the panel's meta line while the comments are still listed with their words. */
function fileLine(data: FileCommentsResult | undefined, older: boolean): string | null {
  if (data?.file.state === 'unreachable') return 'The file can’t be opened right now: its site is not answering. The comments are listed as they were.'
  if (data?.file.state === 'missing') return 'This file was moved or deleted. Its comments have no pins.'
  if (older) return 'This file changed since it was opened. Its comments are on the new version, so they have no pins here.'
  return null
}

/**
 * The panel's body: the tabs and ＋ Add, the Add (or Edit) form, the list, or one comment's thread. A first read that
 * failed is the nudge in place of the list; Delete asks first, since it cannot be taken back.
 */
export function CommentsBody(p: {
  data: FileCommentsResult | undefined
  nudge: ReactNode
  people: CommentPeople
  numbers: Map<string, number>
  lost: readonly string[]
  phone: boolean
  tab: CommentsTab
  onTab: (tab: CommentsTab) => void
  thread: string | null
  onThread: (id: string | null) => void
  selected: string | null
  adding: { part: CommentPart | null; fromPage: boolean } | null
  takesPicks: boolean
  /** What is drawn is older than the file now (*Show the new version* opens it again). */
  older?: { onShowNew?: () => void }
  onStartAdding: () => void
  onCancelAdding: () => void
  posted: string
  editing: string | null
  onEdit: (id: string | null) => void
  actions: Actions
  /** The fingerprint of the file as the renderer drew it, what an Add is pinned to. */
  fingerprint?: string
  onAdded: () => void
  mention: CommentMention
  /** Lets go of the chosen comment: a press on the chosen card again, or on an empty part of the list. */
  onDeselect: () => void
}) {
  const [deleting, setDeleting] = useState<string | null>(null)
  const { data, actions } = p
  if (!data) return <>{p.nudge ?? <p role="status" className="px-4 py-6 text-small text-text-muted">Opening…</p>}</>

  const open = data.open as CommentView[]
  const resolved = data.resolved as CommentView[]
  const all = [...open, ...resolved]
  const menuOf = (c: CommentView): CommentMenuActions => ({
    ...(c.mayChange ? { onEdit: () => p.onEdit(c.id), onDelete: () => setDeleting(c.id) } : {}),
  })
  const confirm = (
    <ConfirmDialog
      open={deleting !== null}
      title="Delete this comment?"
      description="It is removed for everyone who sees this file. This can’t be undone."
      confirmLabel="Delete"
      onCancel={() => setDeleting(null)}
      onConfirm={() => {
        const id = deleting
        setDeleting(null)
        if (id) void actions.remove(id).then(ok => { if (ok && p.thread === id) p.onThread(null) })
      }}
    />
  )

  const shown = p.thread ? all.find(c => c.id === p.thread) : undefined
  if (shown) {
    const editingThis = p.editing === shown.id
    return (
      <>
        {editingThis ? (
          <div className="p-4">
            <AddCommentForm picked={shown.part} fromPage={false} posted="" phone={p.phone} editing={{ says: shown.says }}
              onAdd={async says => { const r = await actions.edit(shown.id, says); if (r.ok) p.onEdit(null); return r }}
              onCancel={() => p.onEdit(null)} />
          </div>
        ) : (
          <CommentThread
            key={shown.id}
            comment={shown} n={p.numbers.get(shown.id) ?? 0} people={p.people} phone={p.phone} mention={p.mention}
            onBack={() => p.onThread(null)}
            onReply={(says, to) => actions.reply(shown.id, says, to)}
            onResolve={() => void actions.resolve(shown.id)}
            menu={menuOf(shown)}
          />
        )}
        {confirm}
      </>
    )
  }

  const list = p.tab === 'open' ? open : resolved
  const line = fileLine(data, !!p.older)
  const showNew = p.older?.onShowNew && !fileLine(data, false) ? { label: 'Show the new version', onClick: p.older.onShowNew } : undefined
  const editingRow = p.editing ? all.find(c => c.id === p.editing) : undefined
  return (
    <>
      <CommentsTabs
        tab={p.tab} open={open} resolved={resolved} adding={!!p.adding}
        mayAdd={data.mayPost && p.takesPicks && data.file.state !== 'missing'} phone={p.phone}
        onTab={p.onTab} onAdd={p.onStartAdding}
      />
      {(line || p.nudge) && <div className="px-4 pt-2">{p.nudge ?? <Nudge place="meta" {...(showNew && { action: showNew })}>{line}</Nudge>}</div>}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pb-4 pt-3" data-testid="comments-list-area"
        onClick={e => { if (p.selected && !(e.target instanceof Element && e.target.closest('li, button, a, input, textarea, select, label, form, [role="dialog"]'))) p.onDeselect() }}>
        {p.adding && (
          <AddCommentForm
            picked={p.adding.part} fromPage={p.adding.fromPage} posted={p.posted} phone={p.phone}
            onAdd={async says => {
              const r = await actions.add(p.adding!.part!, says, p.adding!.fromPage, p.fingerprint)
              if (r.ok) p.onAdded()
              return r
            }}
            onCancel={p.onCancelAdding}
          />
        )}
        {editingRow && (
          <AddCommentForm picked={editingRow.part} fromPage={false} posted="" phone={p.phone} editing={{ says: editingRow.says }}
            onAdd={async says => { const r = await actions.edit(editingRow.id, says); if (r.ok) p.onEdit(null); return r }}
            onCancel={() => p.onEdit(null)} />
        )}
        {list.length === 0 && !p.adding ? <CommentsEmpty tab={p.tab} /> : (
          <ul className="space-y-2" aria-label={p.tab === 'open' ? 'Open comments' : 'Resolved comments'}>
            {list.map(c => (
              <CommentRow
                key={c.id} comment={c} n={p.numbers.get(c.id) ?? 0} people={p.people}
                selected={p.selected === c.id} lost={p.lost.includes(c.id)} phone={p.phone}
                mention={p.mention}
                onOpen={() => p.onThread(c.id)}
                onPress={() => (p.selected === c.id ? p.onDeselect() : p.onThread(c.id))}
              />
            ))}
          </ul>
        )}
      </div>
      {confirm}
    </>
  )
}
