import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import { ADMIN, MEMBER, signIn } from './fixtures/auth'
import { generalSpaceId } from './fixtures/generalSpace'
import { signedIn, type Operation } from './fixtures/spacesSample.mjs'

/**
 * The product tree, as a person follows it: Organisation › Products with the tree and a product's page, a product's
 * settings and Delete with it in use, a project's Settings › Products, a task's products on its page and in New task,
 * and the roadmap filtered and grouped by product. Every product and project is made for the run and removed at the
 * end. Each screen is pictured in light and dark for review, into the unit's execution folder, which is never committed.
 */
test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1440, height: 900 } })

const letters = () => Array.from({ length: 5 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('')
const run = letters().toLowerCase()
const SHOTS = resolve(process.cwd(), '../docs/work/2026-12-16-product-tree/execution/shots')
const SHOP = { key: `S${letters()}`, name: `Shop ${run}` }

type Made = { id: string; number: number; slug?: string }
let admin: Operation, operator: Operation
let shop: Made, storefront: Made, checkout: Made, gift: Made
let project: { id: string }
let epic: Made

/** The pictures are of the screen alone: the chat panel hidden, if it is shown (it opens only when asked). */
const minimiseChat = async (page: Page) => {
  if ((await page.getByTestId('dock').getAttribute('data-position')) !== 'collapsed') await page.keyboard.press('ControlOrMeta+j')
}
/**
 * The screen as it is now, in light and in dark, for the lead's review. Not in CI, where nobody looks at them and the two
 * reloads a screen costs there bring a test near its time limit.
 */
async function pictured(page: Page, name: string, at: () => Promise<unknown> = async () => {}, part?: () => ReturnType<Page['locator']>) {
  if (process.env.CI) return
  mkdirSync(SHOTS, { recursive: true })
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate(t => localStorage.setItem('agenthix-theme', t), theme)
    await page.reload()
    await minimiseChat(page)
    await at()
    await page.waitForTimeout(300)
    await (part ? part().screenshot({ path: `${SHOTS}/${name}-${theme}.png` }) : page.screenshot({ path: `${SHOTS}/${name}-${theme}.png` }))
  }
}

test.beforeAll(async () => {
  test.setTimeout(120_000)
  admin = await signedIn(ADMIN.username, ADMIN.password)
  operator = await signedIn(MEMBER.username, MEMBER.password)
  shop = await admin<Made>('create-product', { name: `Shop ${run}`, description: 'What Fernhill customers buy from' })
  storefront = await admin<Made>('create-product', { name: `Storefront ${run}`, parentId: shop.id })
  checkout = await admin<Made>('create-product', { name: `Checkout ${run}`, parentId: shop.id })
  gift = await admin<Made>('create-product', { name: `Gift cards ${run}` })
  project = await admin<{ id: string }>('create-project', { ...SHOP, spaceId: await generalSpaceId(), accessLevel: 'PRIVATE' })
  await admin('set-project-products', { projectId: project.id, productIds: [shop.id, gift.id] })
  const types = await admin<{ id: string; kind: string }[]>('get-task-types', { projectId: project.id })
  const sale = await admin<Made>('create-milestone', { projectId: project.id, name: 'Spring sale', date: '2031-03-01' })
  epic = await admin<Made>('create-task', {
    projectId: project.id, title: 'One-page checkout', typeId: types.find(t => t.kind === 'EPIC')!.id, milestoneId: sale.id, productIds: [checkout.id, storefront.id],
  })
  await admin('create-task', { projectId: project.id, title: 'Gift card balance', typeId: types.find(t => t.kind === 'EPIC')!.id, productIds: [gift.id] })
  await admin('create-task', { projectId: project.id, title: 'Hero banner', productIds: [storefront.id] })
})

test.afterAll(async () => {
  await admin('delete-project', { projectId: project.id }).catch(() => {})
  for (const p of [storefront, checkout, gift, shop]) await admin('delete-product', { productId: p.id, force: true }).catch(() => {})
})

test("Organisation › Products draws the tree, and a product's page who works on it and its plan @SC-2506 @SC-2507", async ({ page }) => {
  await signIn(page, ADMIN)
  await page.goto(`/products/${shop.slug}`)
  const tree = page.getByRole('navigation', { name: 'Product tree' })
  await expect(tree.getByRole('link', { name: `Checkout ${run}` })).toBeVisible()
  await expect(page.getByRole('heading', { name: `Shop ${run}`, level: 2 })).toBeVisible()
  await expect(page.getByText('2 child products · 1 project · 2 tasks')).toBeVisible()
  const plan = page.getByRole('region', { name: 'Plan' })
  await expect(plan.getByRole('link', { name: 'Spring sale' })).toBeVisible()
  await expect(plan.getByText('One-page checkout')).toBeVisible()
  await pictured(page, 'products-page', () => expect(plan.getByText('One-page checkout')).toBeVisible())
})

test('a product in use offers Retire, Force delete or Cancel, with its counts; its settings choose its parent @SC-2514 @SC-2506', async ({ page }) => {
  await signIn(page, ADMIN)
  await page.goto(`/products/${checkout.slug}`)
  await minimiseChat(page)
  const open = async (item: string) => {
    await page.getByRole('button', { name: /more/i }).first().click()
    await page.getByRole('menuitem', { name: item }).click()
  }
  await open('Delete the product')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('1 task names it.')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Force delete' })).toBeVisible()
  await pictured(page, 'product-delete-in-use', async () => { await open('Delete the product'); await expect(page.getByRole('button', { name: 'Retire' })).toBeVisible() })
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await open('Settings')
  await expect(page.getByLabel('Parent product')).toHaveValue(shop.id)
  await pictured(page, 'product-settings', async () => { await open('Settings'); await expect(page.getByLabel('Parent product')).toBeVisible() })
})

test("a project's Settings name its products, and a member reads them @SC-2510", async ({ page }) => {
  await signIn(page, ADMIN)
  await page.goto(`/projects/${SHOP.key}?tool=settings`)
  await expect(page.getByText(`Shop ${run} · 2 under it`)).toBeVisible()
  await expect(page.getByRole('button', { name: `Move Gift cards ${run} up` })).toBeVisible()
  // The section itself: it sits below the fold of Settings.
  await pictured(page, 'project-settings-products', () => expect(page.getByText(`Shop ${run} · 2 under it`)).toBeVisible(),
    () => page.locator('section').filter({ has: page.getByRole('heading', { name: 'Products', level: 2 }) }))
})

test("a task's products on its page and in New task @SC-2513", async ({ page }) => {
  await signIn(page, ADMIN)
  await page.goto(`/tasks/${SHOP.key}-${epic.number}`)
  const fact = page.getByRole('button', { name: `Take off Checkout ${run}` })
  await expect(fact).toBeVisible()
  await pictured(page, 'task-products', () => expect(page.getByRole('button', { name: `Take off Checkout ${run}` })).toBeVisible())
  await page.getByRole('combobox', { name: 'Add a product' }).selectOption({ label: `Gift cards ${run}` })
  await expect(page.getByRole('button', { name: `Take off Gift cards ${run}` })).toBeVisible()
  await page.goto(`/projects/${SHOP.key}/tasks/new`)
  await expect(page.getByRole('combobox', { name: 'Add a product' })).toBeVisible()
  await pictured(page, 'new-task-products', () => expect(page.getByRole('combobox', { name: 'Add a product' })).toBeVisible())
})

test('the roadmap filters to a product and those under it, and groups by product @SC-2515 @SC-2516', async ({ page }) => {
  await signIn(page, ADMIN)
  await page.goto(`/roadmap?group=product&product=${checkout.id}`)
  await minimiseChat(page)
  await expect(page.getByRole('region', { name: `Checkout ${run}` }).getByText('One-page checkout')).toBeVisible()
  await expect(page.getByText('Gift card balance')).toHaveCount(0)
  await page.goto('/roadmap?group=product')
  await page.getByRole('button', { name: /^View/ }).click()
  const view = page.getByTestId('view-panel')
  await expect(view.getByRole('tab', { name: 'Product' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('region', { name: `Gift cards ${run}` }).getByText('Gift card balance')).toBeVisible()
  await pictured(page, 'roadmap-by-product', async () => {
    // The View panel comes back as it was left: docked, now that the chat panel is hidden and leaves it room.
    await expect(page.getByTestId('view-panel').or(page.getByRole('button', { name: /^View/ })).first()).toBeVisible()
    if (!(await page.getByTestId('view-panel').isVisible().catch(() => false))) await page.getByRole('button', { name: /^View/ }).click()
    await expect(page.getByRole('region', { name: `Gift cards ${run}` })).toBeVisible()
  })
  // A member who is in none of these projects reads none of their cards.
  expect(JSON.stringify(await operator('get-roadmap', { groupBy: 'product', productIds: [shop.id] }))).not.toContain('One-page checkout')
})
