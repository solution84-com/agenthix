// Types for spacesSample.mjs, which node also runs on its own.
export type SamplePerson = { username: string; name: string; role: 'ADMIN' | 'MEMBER' }
export type SampleSpace = { key: string; name: string; description: string; admins: string[]; members: string[] }
export type SampleProject = {
  name: string
  key: string
  by: string
  space?: string
  personal?: boolean
  accessLevel?: 'PRIVATE' | 'SPACE' | 'OPEN'
  startsOn?: string
  finishesOn?: string
  people?: Record<string, 'ADMIN' | 'MEMBER' | 'VIEWER'>
  closedBy?: string
}

export const SAMPLE_PASSWORD: string
export const PEOPLE: Record<'robin' | 'sam' | 'priya' | 'dana' | 'jo' | 'alex', SamplePerson>
export const SPACES: Record<'shop' | 'finance' | 'leadership', SampleSpace>
export const PROJECTS: Record<'ops' | 'audit' | 'costing' | 'expenses' | 'oldBudget' | 'shopOps' | 'sale' | 'supplier' | 'boardPack' | 'hiring' | 'handbook' | 'talk' | 'tax', SampleProject>

/** One of hq's operations, called as the signed-in person; `T` is what the caller knows it answers. */
export type Operation = <T = unknown>(name: string, args: unknown) => Promise<T>

/** The calls the spec makes on hq's database, typed by hand: the generated client follows whoever built it. */
export type SampleDb = {
  project: {
    findUnique(args: object): Promise<{ id: string; key: string; spaceId: string; accessLevel: string; closedAt: Date | null } | null>
    update(args: object): Promise<unknown>
  }
  projectMember: { findUnique(args: object): Promise<{ role: string } | null> }
  space: { findUnique(args: object): Promise<{ id: string } | null> }
  user: { findUnique(args: object): Promise<{ deactivatedAt: Date | null } | null> }
  $disconnect(): Promise<void>
}

export function assertSampleDatabase(db: unknown, url: string): Promise<void>
export function sampleDatabase(): Promise<SampleDb>
export function signedIn(username: string, password?: string): Promise<Operation>
export function makePerson(person: SamplePerson, password?: string): Promise<string>
export function seedSpacesSample(): Promise<{ people: Record<string, string>; spaces: Record<string, string>; projects: Record<string, string> }>
