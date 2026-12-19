import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import { MENU_ITEM, MENU_ITEM_CHOSEN, SearchField } from '@agenthix/ui/primitives'

export interface PickerChoice { id: string; words: ReactNode }

export interface PickerListProps {
  label: string
  /** What the search looks in: "Name or key". */
  searchLabel: string
  typed: string
  onTyped: (text: string) => void
  /** Undefined while they are read. */
  choices: PickerChoice[] | undefined
  onPick: (id: string) => void
  /** Takes away what is chosen; `words` is the row that does. Offered before anything is typed. */
  clear?: { words: string; onClear: () => void }
  /** A row above the choices that is none of them: in sight until something is typed that isn't in its name. */
  beside?: { name: string; words: ReactNode; onPick: () => void }
  /** In place of the choices: their read failed. */
  failed?: ReactNode
  empty: string
  /** Under the choices: what choosing one tells others. */
  note?: string
  /** Escape, or one taken. */
  onClose: () => void
  /** It is a field's: leaving it with Tab closes it too. */
  closesOnTab?: boolean
}

const CLEAR = '\u0000clear', BESIDE = '\u0000beside'

/**
 * A search with what it finds under it: typing narrows them; ↑ and ↓ move, Enter takes the one marked, Escape closes.
 * It is what a `PickerField` opens, and what a filter chooses a task from.
 */
export function PickerList(p: PickerListProps) {
  const [at, setAt] = useState(0)
  const list = useId()
  const besides = !!p.beside && p.beside.name.toLowerCase().includes(p.typed.trim().toLowerCase())
  const rows: PickerChoice[] = [...(p.clear && !p.typed ? [{ id: CLEAR, words: p.clear.words }] : []), ...(besides ? [{ id: BESIDE, words: p.beside!.words }] : []), ...(p.choices ?? [])]
  const marked = Math.min(at, rows.length - 1)
  const take = (id: string) => { p.onClose(); if (id === CLEAR) p.clear!.onClear(); else if (id === BESIDE) p.beside!.onPick(); else p.onPick(id) }
  const rowId = (n: number) => `${list}-${n}`
  const mark = (n: number) => { setAt(n); document.getElementById(rowId(n))?.scrollIntoView?.({ block: 'nearest' }) }

  const onKeyDown = (e: KeyboardEvent) => {
    const keys: Record<string, (() => void) | undefined> = {
      Escape: p.onClose,
      ...(p.closesOnTab ? { Tab: p.onClose } : {}),
      ArrowDown: rows.length ? () => mark((marked + 1) % rows.length) : undefined,
      ArrowUp: rows.length ? () => mark((marked + rows.length - 1) % rows.length) : undefined,
      Enter: () => { if (rows[marked]) take(rows[marked].id) },
    }
    if (!(e.key in keys) || e.nativeEvent.isComposing) return
    // Its own keys: in a form Enter would send it, and in a dialog Escape would close it.
    e.preventDefault()
    e.stopPropagation()
    keys[e.key]?.()
  }

  return (
    <div onKeyDown={onKeyDown}>
      <SearchField
        label={p.searchLabel} value={p.typed} onChange={(text) => { p.onTyped(text); setAt(0) }} className="w-full"
        inputProps={{
          role: 'combobox', autoFocus: true, autoComplete: 'off', 'aria-expanded': true, 'aria-controls': list,
          'aria-activedescendant': rows.length ? rowId(marked) : undefined,
        }}
      />
      <div id={list} role="listbox" aria-label={p.label} aria-busy={p.choices === undefined && !p.failed} className="mt-1.5 max-h-64 overflow-y-auto">
        {rows.map((c, n) => (
          <button
            key={c.id} id={rowId(n)} type="button" role="option" aria-selected={n === marked} tabIndex={-1}
            // Pressed, the search keeps the focus.
            onMouseDown={e => e.preventDefault()} onMouseMove={() => setAt(n)} onClick={() => take(c.id)} className={n === marked ? MENU_ITEM_CHOSEN : MENU_ITEM}
          >
            {c.words}
          </button>
        ))}
      </div>
      {p.failed ? <div className="px-3 py-2">{p.failed}</div>
        : p.choices === undefined ? <p className="px-3 py-2 text-small text-text-muted">Loading…</p>
          : p.choices.length === 0 && !(besides && p.typed) && <p role="status" className="px-3 py-2 text-small text-text-muted">{p.empty}</p>}
      {p.note && <p className="mt-1 border-t border-border-subtle px-3 pb-1 pt-2 text-micro text-text-muted">{p.note}</p>}
    </div>
  )
}
