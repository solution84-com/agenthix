/**
 * The words the space pages say (spaces-screens.md N8–N17, §6), kept apart from the pages so each is said one way and
 * tested once. Client-safe: nothing here reads the server.
 */
import type { ProjectAccessLevel } from '@agenthix/core'

type Named = { name: string }

export const ACCESS_WORDS: Record<ProjectAccessLevel, string> = {
  PRIVATE: 'Only its people see it',
  SPACE: 'Everyone in the space sees its tasks',
  OPEN: 'Everyone in the organisation sees its tasks',
}

/** "Sam", "Sam or Priya", "Sam, Priya or Lee". */
export function namesOr(people: readonly Named[]): string {
  const names = people.map(p => p.name)
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`
}

/** "Sam and Priya": the projects a guest is in. */
export function namesAnd(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/**
 * Whom to ask. With no admin listed it names none and says nothing of why: that a space has no admin is told only to
 * org admins (S8), who appoint one.
 */
export function askAdmins(admins: readonly Named[]): string {
  return admins.length ? `Ask ${namesOr(admins)}.` : 'Ask an organisation admin.'
}

/**
 * "Admins: Sam, Priya." with "6 people" for its members (N10). With none listed: "No admin." when `noAdmin` (an org
 * admin, of a space that has none: S8), and for anyone else no word about its admins.
 */
export function adminsLine(admins: readonly Named[], peopleCount?: number, noAdmin = false): string {
  const who = admins.length > 0
    ? `${admins.length === 1 ? 'Admin' : 'Admins'}: ${admins.map(a => a.name).join(', ')}.`
    : noAdmin ? 'No admin.' : ''
  if (peopleCount === undefined) return who
  return [who, `${peopleCount} ${peopleCount === 1 ? 'person' : 'people'}`].filter(Boolean).join(' ')
}

/** What being in a space gives (N10, N16): nothing inside a project. */
export const BEING_HERE_GIVES =
  'You see the tasks of its projects that are open to the space or the organisation. Being here never gives you the work of one.'

export function peoplePageNote(spaceName: string): string {
  return `Being in ${spaceName} gives nothing inside a project: each project decides who is in it.`
}

/** The reason alone, for the refused control's tooltip, before anything is pressed. */
export function lastAdminReason(spaceName: string): string {
  return `${spaceName} needs at least one admin. Make someone else an admin first.`
}

/** What the dialog says when the refused control is pressed anyway (N16). */
export function lastAdminRefusal(spaceName: string): string {
  return `${lastAdminReason(spaceName)} Nothing was changed.`
}

/**
 * N15: what an empty Projects says, to its admins and to everyone else. `askedAbove` when the page already says whom to
 * ask (N12's landing line), so it is said once.
 */
export function noProjectsWords(o: { isAdmin: boolean; admins: readonly Named[]; askedAbove?: boolean }): string {
  if (o.isAdmin) return 'No projects here yet.'
  return o.askedAbove ? 'Nothing here you can see yet.' : `Nothing here you can see yet. ${askAdmins(o.admins)}`
}

const DAY: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }

/** A project's dates as a card shows them: "Ongoing" with none, and a day as stored (a date, not a moment). */
export function datesLine(startsOn: Date | string | null, finishesOn: Date | string | null): string {
  const day = (d: Date | string) => new Date(d).toLocaleDateString('en-GB', DAY)
  if (!startsOn && !finishesOn) return 'Ongoing'
  if (startsOn && finishesOn) return `${day(startsOn)} – ${day(finishesOn)}`
  return startsOn ? `From ${day(startsOn)}` : `Until ${day(finishesOn!)}`
}

/** "1 project", "3 projects". */
export const projectCount = (n: number) => `${n} ${n === 1 ? 'project' : 'projects'}`

// The same form hq checks (`spaceFields.ts`, server-only): lower-case letters, digits and single hyphens.
const KEY_FORM = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
export const SPACE_KEY_MIN = 2
export const SPACE_KEY_MAX = 32

/** A key suggested from a space's name (N9): "Finance & Ops" → "finance-ops". Empty when the name gives none. */
export function suggestSpaceKey(name: string): string {
  const k = name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+/, '').replace(/-+$/, '')
  return k.slice(0, SPACE_KEY_MAX).replace(/-+$/, '')
}

/** Why a key would be refused, before it is sent; null when hq would take its form. Whether it is free is hq's to say. */
export function spaceKeyProblem(key: string): string | null {
  const k = key.trim().toLowerCase()
  if (k.length < SPACE_KEY_MIN || k.length > SPACE_KEY_MAX || !KEY_FORM.test(k)) {
    return `${SPACE_KEY_MIN} to ${SPACE_KEY_MAX} lower-case letters, digits and single hyphens, starting with a letter, such as "finance".`
  }
  if (k === 'general' || k.startsWith('person-')) return `"${k}" is kept for the spaces hq makes itself. Choose a different key.`
  return null
}

/** hq's 409 on a key another space holds (the only 409 the key operations answer with). */
export function isKeyTakenFailure(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { statusCode?: unknown }).statusCode === 409
}

/** Said under the key field, like a reserved key: trying again cannot work, a different key can. */
export function keyTakenWords(key: string): string {
  return `The key "${key}" is already in use by another space. Choose a different key.`
}
