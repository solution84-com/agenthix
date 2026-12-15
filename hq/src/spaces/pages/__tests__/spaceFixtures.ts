/**
 * Each viewer's view of Finance exactly as `spaceView.ts` builds it: only the keys that standing is sent, so a page
 * that leans on a field another view carries shows it here.
 */
import type { SpaceProjectCard, SpaceViewOf } from '../../spaceView'

export const SAM = { userId: 'u-sam', name: 'Sam', handle: 'sam', avatarUrl: null, state: 'active' as const }
export const PRIYA = { userId: 'u-priya', name: 'Priya', handle: 'priya', avatarUrl: null, state: 'active' as const }

export function card(over: Partial<SpaceProjectCard> & Pick<SpaceProjectCard, 'name'>): SpaceProjectCard {
  return {
    id: `p-${over.name}`, key: over.name.slice(0, 3).toUpperCase(), accessLevel: 'PRIVATE',
    startsOn: null, finishesOn: null, closedAt: null, isMember: false, myRole: null, joinable: false, ...over,
  }
}

export const OPS = card({ name: 'Finance operations', key: 'FINOPS', accessLevel: 'SPACE', isMember: true })
export const AUDIT = card({ name: '2027 audit', key: 'AUDIT', startsOn: new Date('2027-02-01'), finishesOn: new Date('2027-05-31'), isMember: true })
export const COSTING = card({ name: 'Launch costing', key: 'COST', accessLevel: 'OPEN', joinable: true })
export const OLD = card({ name: 'Old budget', key: 'OLD', accessLevel: 'OPEN', closedAt: new Date('2026-11-30'), joinable: true })

const REF = { id: 's-fin', name: 'Finance', key: 'finance', kind: 'TEAM' as const, description: 'Money in and out' }

export function memberView(myRole: 'ADMIN' | 'MEMBER' = 'MEMBER', projects = [OPS, AUDIT, COSTING, OLD]): SpaceViewOf {
  return {
    ...REF, standing: 'member', myRole, admins: [SAM, PRIYA],
    sections: ['overview', 'projects', 'people', 'settings'], projects, peopleCount: 6, defaultSiteId: null,
  }
}

export function guestView(): SpaceViewOf {
  return {
    ...REF, standing: 'throughProject', myRole: null, admins: [SAM, PRIYA],
    sections: ['overview', 'projects'], projects: [{ ...COSTING, isMember: true, joinable: false }],
  }
}

export function neitherView(projects = [COSTING]): SpaceViewOf {
  return { ...REF, standing: 'neither', myRole: null, admins: [SAM, PRIYA], sections: ['overview'], projects }
}

export const FACT = {
  id: 'p-secret', key: 'SECRET', name: 'Board pay review', space: { id: REF.id, key: REF.key, name: REF.name },
  admins: [SAM], memberCount: 3, lastActivityAt: new Date('2026-12-01'), closedAt: null,
}

export function orgAdminView(admins = [SAM, PRIYA]): SpaceViewOf {
  return {
    ...REF, standing: 'orgAdmin', myRole: null, admins,
    sections: ['overview', 'projects', 'settings'], projects: [COSTING], defaultSiteId: null, facts: [FACT],
  }
}

export function personView(): SpaceViewOf {
  return {
    id: 's-me', name: 'Dana', key: 'person-u-dana', kind: 'PERSON', description: null, standing: 'member', myRole: null,
    admins: [], sections: ['overview', 'projects', 'settings'], projects: [card({ name: 'Personal', key: 'DANA', isMember: true })],
  }
}
