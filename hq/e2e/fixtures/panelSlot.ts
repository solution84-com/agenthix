import { expect, type Page } from '@playwright/test'
import { signIn, ADMIN, MEMBER, SERVER_URL, callOperation, sessionToken } from './auth'
import { generalSpaceId } from './generalSpace'

// What the panel slot's specs share: the widths, the rail and its panels, Home at a width (panelSlot.spec.ts,
// panelSlotDocked.spec.ts), and a project the e2e operator loses (panelSlotPlaces.spec.ts, panelSlotPanels.spec.ts).

export const WIDTHS = [1440, 1280, 1100] as const
export const DOCKING_WIDTHS = [1440, 1280] as const

export const rail = (page: Page) => page.getByRole('navigation', { name: 'Main' })
/** A rail place by its name; a count may follow it in the label ("Your tasks, 2 need you"). */
export const railItem = (page: Page, name: string) => rail(page).getByRole('link', { name: new RegExp(`^${name}(,|$)`) })
export const menu = (page: Page, title: string) => page.getByRole('navigation', { name: `${title} menu` })
export const floating = (page: Page) => page.locator('[data-testid="place-menu"][data-mode="floating"]')

export async function centre(page: Page, name: string): Promise<{ x: number; y: number }> {
  const box = (await railItem(page, name).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/**
 * Home at a width, in a browser whose kept choice is floating unless `docked`: a rest floats a panel only while the slot
 * floats (P8), so the hover and keyboard tests start there.
 */
export async function openHome(page: Page, width: number, { docked = false }: { docked?: boolean } = {}) {
  await page.setViewportSize({ width, height: 900 })
  await signIn(page, ADMIN)
  await page.evaluate((d) => localStorage.setItem('panelSlotDocked', d ? '1' : '0'), docked)
  await page.goto('/')
  await expect(rail(page)).toBeVisible()
  await expect(page.getByTestId('place-menu')).toHaveCount(0)
}

export const letters = (n: number) => Array.from({ length: n }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('')

/** A change made as the e2e administrator while the page is signed in as someone else. */
async function asAdmin<T = unknown>(name: string, args: unknown): Promise<T> {
  const login = await fetch(`${SERVER_URL}/auth/username/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ADMIN),
  })
  const { sessionId } = await login.json() as { sessionId: string }
  const res = await fetch(`${SERVER_URL}/operations/${name}`, {
    method: 'POST', headers: { Authorization: `Bearer ${sessionId}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ json: args }),
  })
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`)
  return ((await res.json()) as { json: T }).json
}

/**
 * A private project in General made for one test, with the e2e operator (a member, not an org admin, who would be
 * shown the project's facts instead of "Not found") in it, and a way to take them out of it.
 */
export async function projectTheOperatorLoses(page: Page): Promise<{ key: string; name: string; remove: () => Promise<void> }> {
  await signIn(page, MEMBER)
  const me = await callOperation(page, 'get-org-people-to-choose', await sessionToken(page), { search: 'operator' })
  const { json } = await me.json() as { json: { people: { id: string; name: string }[] } }
  const operator = json.people.find((p) => /operator/i.test(p.name))!
  const key = letters(6)
  const name = `Lost place ${key}`
  const project = await asAdmin<{ id: string }>('create-project', { name, key, spaceId: await generalSpaceId(), accessLevel: 'PRIVATE' })
  await asAdmin('add-project-member', { projectId: project.id, userId: operator.id, role: 'MEMBER' })
  const remove = async () => { await asAdmin('remove-project-member', { projectId: project.id, userId: operator.id, openTasks: { kind: 'wait' } }) }
  return { key, name, remove }
}
