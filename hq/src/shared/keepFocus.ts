/**
 * Keeps the keyboard's place across a press whose button goes away or is greyed while HQ works: dismissing a row,
 * choosing an owner, closing the dialog that says it failed. Without it the focus falls to the page itself, and the
 * next Tab starts again at the top (DESIGN-SYSTEM.md, focus after an action).
 */
const EVERY_MS = 50
/** How long after the press the screen may still change: the answer, then the lists read again. A dialog open meanwhile doesn't count. */
const FOR_MS = 6_000

const lost = () => !document.activeElement || document.activeElement === document.body
const DIALOG = '[role="dialog"], [role="alertdialog"], dialog[open]'
const dialogOpen = () => document.querySelector(DIALOG) !== null
const pageHeading = () => document.querySelector<HTMLElement>('main h1, h1')
/** The heading above it on the page: near what was pressed when its own part has none, or went. */
const headingAbove = (el: Element) => {
  const page = pageHeading()
  const follows = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  return page && [...document.querySelectorAll<HTMLElement>('h2, h3')].filter(h => follows(page, h) && follows(h, el) && !h.closest('section, [role="region"]')?.contains(el)).at(-1)
}
const usable = (el: HTMLElement) => el.isConnected && !el.matches(':disabled')

function take(el: HTMLElement): void {
  if (!el.matches('a, button, input, select, textarea, [tabindex]')) el.tabIndex = -1
  el.focus({ preventScroll: true })
}

let stop: (() => void) | null = null
/** Gives the one at work its whole time again: Try again, in the dialog that says a press failed, is that press again. */
let again: (() => void) | null = null

/**
 * Call it as the button is pressed. Whenever the focus is lost it goes back to `pressed`, else to the heading of the
 * part it was in, else to the one above it, else to the page's. It ends once the person puts the focus anywhere themselves.
 */
export function keepFocus(pressed: Element | null = document.activeElement): void {
  if (pressed?.closest(DIALOG) && again) return again()
  stop?.()
  if (!(pressed instanceof HTMLElement) || pressed === document.body) return
  const part = pressed.closest('section, [role="region"]')?.querySelector<HTMLElement>('h2, h3') ?? null
  const above = headingAbove(pressed)
  let given: Element | null = pressed
  let left = FOR_MS
  const end = () => { clearInterval(timer); document.removeEventListener('pointerdown', away, true); stop = again = null }
  const away = () => { if (!dialogOpen()) end() }
  const look = () => {
    if (dialogOpen()) return
    left -= EVERY_MS
    if (left <= 0) return end()
    if (!lost()) { if (document.activeElement !== given) end(); return }
    // Greyed while HQ works: it is waited for, not passed over.
    if (pressed.isConnected && !usable(pressed)) return
    const next = [pressed, part, above, pageHeading()].find(el => el && usable(el))
    if (next) { take(next); given = document.activeElement }
  }
  const timer = setInterval(look, EVERY_MS)
  document.addEventListener('pointerdown', away, true)
  stop = end
  again = () => { left = FOR_MS }
}
