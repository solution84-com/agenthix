/**
 * The organisation's people, to choose from when adding someone to a conversation or starting one with them (the
 * unit's collaboration members spec: anyone in the organisation can be added; any member adds). Any member of the
 * organisation may read it; someone signed in who is no longer in it may not. It gives each active person's id, name
 * and picture and nothing else: no handle, email, role or project. Visitors to the demo see only themselves among
 * visitors, as every list of people does.
 */
import { HttpError, prisma } from 'wasp/server'
import { ORG_PEOPLE_TO_CHOOSE_MAX, type GetOrgPeopleToChooseArgs, type OrgPeopleToChoose, type OrgPersonToChoose } from '@agenthix/core'
import { roleAtLeast } from '../server/identity/rolePolicy'
import { ACTIVE_PERSON } from '../server/identity/people'
import { PERSON_SELECT, personSummary } from '../server/identity/personSummary'
import { hideOtherVisitors } from '../demo/visitors'

type Ctx = { user?: { id: string } | null }

export const NOT_IN_THE_ORGANISATION = "Only the organisation's people can see who is in it."

/** The longest search taken. */
const SEARCH_MAX = 80

/** Those whose name contains `search` (ignoring case), by name, at most `max`; `more` when some were left out. */
export function choosable(people: readonly OrgPersonToChoose[], search: string | undefined, max = ORG_PEOPLE_TO_CHOOSE_MAX): OrgPeopleToChoose {
  const wanted = search?.trim().toLowerCase() ?? ''
  const found = people
    .filter(p => wanted === '' || p.name.toLowerCase().includes(wanted))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  return { people: found.slice(0, max), more: found.length > max }
}

export const getOrgPeopleToChoose = async (args: GetOrgPeopleToChooseArgs | undefined, context: Ctx): Promise<OrgPeopleToChoose> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const me = await prisma.user.findUnique({
    where: { id: context.user.id }, select: { deactivatedAt: true, erasedAt: true, settings: { select: { role: true } } },
  })
  if (!me || me.deactivatedAt !== null || me.erasedAt !== null || !roleAtLeast(me.settings?.role ?? null, 'MEMBER')) {
    throw new HttpError(403, NOT_IN_THE_ORGANISATION)
  }
  const search = args?.search
  if (search !== undefined && (typeof search !== 'string' || search.length > SEARCH_MAX)) throw new HttpError(400, 'A search is a short piece of text.')
  const rows = await prisma.user.findMany({
    where: { ...ACTIVE_PERSON, erasedAt: null, ...hideOtherVisitors(context.user.id) }, select: PERSON_SELECT,
  })
  return choosable(rows.map(personSummary).map(p => ({ id: p.userId, name: p.name, avatarUrl: p.avatarUrl })), search)
}
