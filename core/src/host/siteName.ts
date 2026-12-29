/**
 * A site's own name, given by a fleet admin when it is added and changed on its page; its machines keep theirs. A label
 * only: nothing is found or trusted by it, and two sites of one name are refused so that people can tell them apart.
 */
const SITE_NAME = /^[^\p{C}\p{Zl}\p{Zp}]{1,64}$/u

export const SITE_NAME_RULE = "A site's name is 1 to 64 characters, on one line."

/** The name, its ends trimmed; null when it is none. */
export function parseSiteName(v: unknown): string | null {
  const name = typeof v === 'string' ? v.trim() : ''
  return SITE_NAME.test(name) ? name : null
}

export const sameSiteName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()
