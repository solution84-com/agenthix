// @vitest-environment jsdom
/** Organisation › Products: the tree, a product's page, and deleting a product in use (the product tree's Screens). */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const ops = vi.hoisted(() => ({
  data: {} as Record<string, unknown>, role: 'ADMIN',
  deleteProduct: vi.fn(async (_a: unknown) => ({ deleted: true })), updateProduct: vi.fn(async (_a: unknown) => ({ slug: 'checkout' })),
}))
vi.mock('wasp/client/operations', () => ({
  useQuery: (q: string) => ({ data: q === 'getUserSettings' ? { role: ops.role } : ops.data[q], isLoading: false, error: null, dataUpdatedAt: Date.now(), refetch: vi.fn() }),
  useAction: (a: unknown) => a,
  getProducts: 'getProducts', getProductBySlug: 'getProductBySlug', getProductUse: 'getProductUse', getUserSettings: 'getUserSettings',
  deleteProduct: ops.deleteProduct, updateProduct: ops.updateProduct, createProduct: vi.fn(), createProgram: vi.fn(), updateProgram: vi.fn(),
}))
vi.mock('../../../shared/layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))

import { ProductScreen } from '../ProductScreen'
import { DeleteProductDialog, forceWords } from '../DeleteProductDialog'

const listed = (id: string, name: string, parentId: string | null, status = 'active') => ({ id, name, slug: id, description: null, status, parentId, _count: { projects: 0 } })
const PRODUCTS = [listed('shop', 'Shop', null), listed('storefront', 'Storefront', 'shop'), listed('checkout', 'Checkout', 'shop'), listed('gift-cards', 'Gift cards', null, 'sunset')]
const SHOP = 'p1'
const card = (id: string, title: string, products: string[]) => ({
  id, key: `SHOP-${id}`, title, type: { name: 'Epic', kind: 'EPIC' }, status: 'To do', state: 'TODO', project: { id: SHOP, key: 'SHOP', name: 'Shop' },
  due: null, atRisk: null, progress: null, mayPlan: true, products: products.map(p => ({ id: p, name: p[0]!.toUpperCase() + p.slice(1), slug: p })),
})
const PAGE = {
  id: 'shop', name: 'Shop', slug: 'shop', description: 'What customers buy from', vision: null, status: 'active', parent: null, parentId: null,
  projects: [{ id: SHOP, key: 'SHOP', name: 'Shop', description: null, space: { id: 's', name: 'Fernhill' } }],
  children: [
    { id: 'checkout', name: 'Checkout', slug: 'checkout', status: 'active', cards: 2, tasks: 3, childCount: 0 },
    { id: 'storefront', name: 'Storefront', slug: 'storefront', status: 'active', cards: 1, tasks: 2, childCount: 0 },
  ],
  tasks: 4, cards: 2,
  plan: [{ milestone: { id: 'm1', key: 'SHOP-9', name: 'Spring sale', date: '2027-03-01', released: false, project: { id: SHOP, key: 'SHOP', name: 'Shop' } }, cards: [card('1', 'One-page checkout', ['checkout', 'storefront'])] }],
  noMilestone: [card('2', 'Pay in instalments', ['shop', 'checkout'])], operational: [],
}

const show = (slug?: string) => render(<MemoryRouter><ProductScreen slug={slug} /></MemoryRouter>)
beforeEach(() => { ops.role = 'ADMIN'; ops.data = { getProducts: PRODUCTS, getProductBySlug: PAGE }; ops.deleteProduct.mockClear(); ops.updateProduct.mockClear() })
afterEach(cleanup)

describe('Organisation › Products @SC-2506 @SC-2507', () => {
  it('draws the product tree, children beneath their parent and a retired one said so', () => {
    show()
    const tree = within(screen.getByRole('navigation', { name: 'Product tree' }))
    expect(tree.getAllByRole('link').map(l => l.textContent)).toEqual(['Gift cardsRetired', 'Shop', 'Checkout', 'Storefront'])
    expect(screen.getByText('Choose a product to see who works on it and what is planned for it.')).toBeTruthy()
  })

  it("opens a product's page beside the tree: counts, who works on it, its plan by milestone and its child products", () => {
    show('shop')
    expect(within(screen.getByRole('navigation', { name: 'Product tree' })).getByRole('link', { name: 'Shop' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByText('2 child products · 1 project · 4 tasks')).toBeTruthy()
    expect(screen.getByText('SHOP · Fernhill')).toBeTruthy()
    const plan = within(screen.getByRole('region', { name: 'Plan' }))
    expect(plan.getByRole('link', { name: 'Spring sale' })).toBeTruthy()
    expect(plan.getByText('One-page checkout')).toBeTruthy()
    expect(plan.getByText('No milestone')).toBeTruthy()
    expect(plan.getByText(/Shop, Checkout/)).toBeTruthy()
    const children = within(screen.getByRole('region', { name: 'Child products' }))
    expect(children.getByText('2 epics and initiatives · 3 tasks')).toBeTruthy()
  })

  it('says so when no project works on it', () => {
    ops.data.getProductBySlug = { ...PAGE, projects: [], plan: [], noMilestone: [], operational: [], children: [], tasks: 0, cards: 0 }
    show('shop')
    expect(screen.getByText("No project works on Shop yet. A project's admins add it in the project's Settings.")).toBeTruthy()
    expect(screen.getByText('No epic or initiative names Shop or a product under it.')).toBeTruthy()
  })

  it('offers its settings and Delete to an organisation admin alone', () => {
    show('shop')
    expect(screen.getByRole('button', { name: /New/ })).toBeTruthy()
    cleanup()
    ops.role = 'MEMBER'
    show('shop')
    expect(screen.queryByRole('button', { name: /New/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /more/i })).toBeNull()
  })
})

describe('deleting a product (rule 4) @SC-2514', () => {
  const open = (use: unknown, status = 'active') => {
    ops.data.getProductUse = use
    return render(<MemoryRouter><DeleteProductDialog product={{ id: 'checkout', name: 'Checkout', status }} open onClose={vi.fn()} onDeleted={vi.fn()} /></MemoryRouter>)
  }

  it('deletes one nothing uses after a plain confirm', async () => {
    open({ name: 'Checkout', children: 0, projects: 0, tasks: 0, unseen: false })
    expect(screen.getByText('Nothing uses it. It is deleted for good.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(ops.deleteProduct).toHaveBeenCalledWith({ productId: 'checkout', force: false }))
  })

  it('says what uses one in use and offers Retire, Force delete and Cancel', async () => {
    open({ name: 'Checkout', children: 1, projects: 2, tasks: 5, unseen: true })
    expect(screen.getByText("2 projects work on it, 5 tasks name it, it has 1 child product, work you can't see uses it.")).toBeTruthy()
    expect(screen.getByText(/It is taken off 2 projects and 5 tasks, its 1 child product moves up to its parent/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retire' }))
    await waitFor(() => expect(ops.updateProduct).toHaveBeenCalledWith({ productId: 'checkout', status: 'sunset' }))
    fireEvent.click(screen.getByRole('button', { name: 'Force delete' }))
    await waitFor(() => expect(ops.deleteProduct).toHaveBeenCalledWith({ productId: 'checkout', force: true }))
  })

  it('offers no Retire for one already retired', () => {
    open({ name: 'Checkout', children: 0, projects: 1, tasks: 0, unseen: false }, 'sunset')
    expect(screen.queryByRole('button', { name: 'Retire' })).toBeNull()
    expect(forceWords({ name: 'Checkout', children: 0, projects: 1, tasks: 0, unseen: false })).toBe('It is taken off 1 project')
  })
})
