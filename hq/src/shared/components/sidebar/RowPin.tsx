import { useLayoutEffect, useRef, type MouseEvent } from 'react'
import { PinButton } from '../../../pins/components/PinButton'
import type { PinKindName } from '../../../pins/pinTypes'

/**
 * A switcher row's pin, for a space or a project: nothing at rest, pinned or not; on hover or keyboard focus the pin,
 * or the crossed-out pin on a pinned one, which pressing changes without opening the row or closing the list. A phone's
 * rows have none (their room is the name's): there a place is pinned from its own page.
 * It is laid over the row's right edge, out of its flow, so at rest the name has the row's full width; the row
 * (`relative`) gives its name's link `ROW_PIN_ROOM` so the name gives way to the pin on hover or focus.
 */
export function RowPin({ kind, itemId, name, inPanel = false }: { kind: PinKindName; itemId: string; name: string; inPanel?: boolean }) {
  return (
    <span data-row-pin={`${kind}:${itemId}`} className={`absolute inset-y-0 flex items-center ${inPanel ? 'right-1' : 'right-2'}`}>
      <PinButton
        kind={kind}
        itemId={itemId}
        says={{ pin: `Pin ${name}`, unpin: `Unpin ${name}` }}
        unpinIcon
        className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
      />
    </span>
  )
}

/** The right padding a row's link takes while its pin shows: the pin's width and its inset from the row's edge. */
export const ROW_PIN_ROOM = {
  switcher: 'group-hover:pr-10 group-focus-within:pr-10',
  panel: 'group-hover:pr-9 group-focus-within:pr-9',
}

/** Marks a row of a list that `useRowPinFocus` watches. */
export const ROW = { 'data-row': '' }

/**
 * Keeps keyboard focus with an item after its row pin is pressed. Pinning or unpinning moves the row to another group
 * (or out of the list), so the pressed button is redrawn elsewhere and focus would drop to the page. Once it has gone,
 * focus goes to the same item's pin in its new place; if the item left the list, to the row now in its place; else to
 * the list. Focus the person has moved elsewhere is never taken back. Spread the result on the list's element.
 */
export function useRowPinFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const pressed = useRef<{ button: Element; key: string; index: number } | null>(null)

  useLayoutEffect(() => {
    const list = ref.current
    const was = pressed.current
    if (!list || !was || was.button.isConnected) return
    pressed.current = null
    const active = document.activeElement
    if (active && active !== document.body) return
    const again = list.querySelector<HTMLElement>(`[data-row-pin="${was.key}"] button`)
    if (again) return again.focus()
    const rows = list.querySelectorAll('[data-row]')
    const row = rows[Math.min(was.index, rows.length - 1)]
    const link = row?.querySelector<HTMLElement>('a')
    if (link) return link.focus()
    list.focus()
  })

  const onClickCapture = (e: MouseEvent<T>) => {
    const holder = (e.target as Element).closest('[data-row-pin]')
    const button = holder?.querySelector('button')
    if (!holder || !button || !ref.current) return
    const rows = [...ref.current.querySelectorAll('[data-row]')]
    pressed.current = { button, key: holder.getAttribute('data-row-pin') ?? '', index: rows.indexOf(holder.closest('[data-row]') as Element) }
  }

  return { ref, onClickCapture, tabIndex: -1 }
}
