/**
 * What the viewer is asked to draw, from its address's fragment (`#link=/t/<ticket>&theme=dark`, or a file inside a
 * folder ticket, `/t/<ticket>/<path>`). Only a ticket's path is taken, never an origin, so the viewer reads from its
 * own origin alone; the relay checks the path inside the folder again.
 */
export type DiagramAddress = { ticketPath: string; theme: 'light' | 'dark' }

const TICKET_PATH = /^\/t\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*((\/[A-Za-z0-9._~%!$&'()*+,;=:@-]+)*)$/

export function isDiagramTicketPath(link: string): boolean {
  const m = TICKET_PATH.exec(link)
  return !!m && m[1].split('/').slice(1).every(part => part !== '.' && part !== '..')
}

export function readDiagramAddress(hash: string): DiagramAddress | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const link = params.get('link') ?? ''
  if (!isDiagramTicketPath(link)) return null
  return { ticketPath: link, theme: params.get('theme') === 'dark' ? 'dark' : 'light' }
}
