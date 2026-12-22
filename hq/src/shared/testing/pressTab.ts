import { fireEvent } from '@testing-library/react'

const TAB_STOPS = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]'

/** What Tab stops on in the page, in its order: nothing in an `inert` part, nothing hidden. */
export function tabStops(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(TAB_STOPS)].filter((el) => el.tabIndex >= 0 && !el.closest('[inert], [hidden]'))
}

/**
 * Tab as a browser moves it, which jsdom does not: to the next stop in the page's order from where focus is, going
 * round at the end. A key a handler takes moves nothing.
 */
export function pressTab({ shift = false }: { shift?: boolean } = {}): Element | null {
  const from = document.activeElement ?? document.body
  if (!fireEvent.keyDown(from, { key: 'Tab', shiftKey: shift })) return document.activeElement
  const stops = tabStops()
  const after = shift
    ? stops.filter((el) => el.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING && !el.contains(from)).pop() ?? stops.at(-1)
    : stops.find((el) => el !== from && from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) ?? stops[0]
  after?.focus()
  return document.activeElement
}
