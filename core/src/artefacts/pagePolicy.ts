/**
 * The rules a page artefact runs under (adr-0202, artefacts spec section 5): what the renderer's frame allows, the
 * policy its files are served with, and what happens to a link the person clicks. Pure, so hq, the relay and the
 * renderer read one copy.
 *
 * - **The frame** is sandboxed with scripts alone: no same-origin access (so the page has an origin of its own, with no
 *   session of hq's and no way to read the viewer), no top-level navigation, no pop-ups, no forms.
 * - **The policy** lets the page load only its own files (and what the viewer serves from the same files address),
 *   allows requests only to that address, posts no form, embeds no other frame, and may be framed by hq alone.
 * - **A link** opens in a new tab only through the viewer, and only for a click: straight away for hq's own address and
 *   the allow-list, after the full address is shown and confirmed for anything else, and never for any other scheme.
 */

/** The frame's `sandbox` attribute: scripts, and nothing else. */
export const ARTEFACT_PAGE_FRAME_SANDBOX = 'allow-scripts'

const FILES_HOST = /^[A-Za-z0-9.-]+(:\d{1,5})?$/

/**
 * The header policy a page artefact's files are answered with, framed by the wrapper inside `appOrigin` (hq's own)
 * alone. `filesHost`, the host the browser asked, is named beside `'self'` as its tickets' path, with each scheme
 * (`http://<host>/t/ https://<host>/t/`): a sandboxed page's origin is opaque, and WebKit matches `'self'` and a
 * source with no scheme against that origin for its requests, so without them the page's own `fetch` and fonts are
 * refused there. Both name only that host and port's tickets, which is all `'self'` would cover there anyway.
 */
export function artefactPagePolicy(appOrigin: string, filesHost?: string): string {
  const own = filesHost && FILES_HOST.test(filesHost) ? `'self' http://${filesHost}/t/ https://${filesHost}/t/` : "'self'"
  return [
    `default-src ${own}`,
    `script-src ${own} 'unsafe-inline'`,
    `style-src ${own} 'unsafe-inline'`,
    `img-src ${own} data: blob:`,
    `font-src ${own} data:`,
    `media-src ${own} data: blob:`,
    `connect-src ${own}`,
    `worker-src ${own} blob:`,
    "object-src 'none'",
    "frame-src 'none'",
    // Not yet enforced by any browser this was checked against; harmless where it is not (the guard script covers it).
    "webrtc 'block'",
    "base-uri 'self'",
    "form-action 'none'",
    // Its parent is the platform's wrapper on this same files address (pageServing.ts), and that one's is hq.
    `frame-ancestors 'self' ${appOrigin}`,
    `sandbox ${ARTEFACT_PAGE_FRAME_SANDBOX}`,
  ].join('; ')
}

/** The allow-list's hosts by default: GitHub. A host matches itself and its subdomains. */
export const DEFAULT_LINK_ALLOW_LIST: readonly string[] = ['github.com']

export type LinkDecision =
  | { action: 'open'; href: string }
  /** The full address, to be shown before the person chooses Open: "Leaving Agenthix: open https://…?" */
  | { action: 'confirm'; href: string }
  | { action: 'refuse' }

const hostMatches = (host: string, allowed: string) => host === allowed || host.endsWith(`.${allowed}`)

/**
 * What to do with a link a page asks to open. `clicked`: the request came with the person's own click (the viewer
 * reads its user activation); without one, nothing opens without a confirmation, whatever the address.
 */
export function decideLink(raw: unknown, opts: { hqOrigin: string; allowList?: readonly string[]; clicked: boolean }): LinkDecision {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 8192) return { action: 'refuse' }
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return { action: 'refuse' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { action: 'refuse' }
  if (url.username || url.password) return { action: 'confirm', href: url.href }
  if (!opts.clicked) return { action: 'confirm', href: url.href }
  const host = url.hostname.toLowerCase()
  const trusted = url.origin === opts.hqOrigin || (url.protocol === 'https:' && (opts.allowList ?? DEFAULT_LINK_ALLOW_LIST).some(a => hostMatches(host, a.toLowerCase())))
  return { action: trusted ? 'open' : 'confirm', href: url.href }
}

/** What the platform's link script in a page posts to the viewer when the person clicks a link. */
export const ARTEFACT_PAGE_LINK_MESSAGE = 'agenthix:page-link'

export function readPageLinkMessage(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null
  const m = data as Record<string, unknown>
  return m.type === ARTEFACT_PAGE_LINK_MESSAGE && typeof m.href === 'string' ? m.href : null
}
