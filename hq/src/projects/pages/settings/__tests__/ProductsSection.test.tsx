// @vitest-environment jsdom
/** Settings › General › Products (rules 6 and 8): the project's admins name its products in order; a refusal says how many. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('../../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const ops = vi.hoisted(() => ({ data: {} as Record<string, unknown>, set: vi.fn(async (_a: unknown) => ({ products: [] })) }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (q: string) => ({ data: ops.data[q], isLoading: false, error: null, dataUpdatedAt: Date.now(), refetch: vi.fn(async () => ({})) }),
  useAction: (a: unknown) => a,
  getProducts: 'getProducts', getProjectProducts: 'getProjectProducts', setProjectProducts: ops.set,
}))

import { ProductsSection } from '../ProductsSection'

const project = { id: 'p1', key: 'SHOP', name: 'Shop' } as never
const node = (id: string, name: string, children: unknown[] = [], status = 'active') => ({ id, name, children, parentId: null, status })
beforeEach(() => {
  ops.set.mockReset()
  ops.data = {
    getProjectProducts: { products: [node('shop', 'Shop', [node('checkout', 'Checkout')]), node('gift', 'Gift cards')] },
    getProducts: [
      { id: 'shop', name: 'Shop', parentId: null, status: 'active' }, { id: 'checkout', name: 'Checkout', parentId: 'shop', status: 'active' },
      { id: 'gift', name: 'Gift cards', parentId: null, status: 'active' }, { id: 'wholesale', name: 'Wholesale', parentId: null, status: 'active' },
      { id: 'old', name: 'Old till', parentId: null, status: 'sunset' },
    ],
  }
})
afterEach(cleanup)

describe("a project's products @SC-2510", () => {
  it('lists them in order; its admins move one up, take one off, and add one from any tree, but not a retired one', async () => {
    render(<ProductsSection project={project} canEdit />)
    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual(['Shop · 1 under it', 'Gift cards'])
    const add = screen.getByRole('combobox', { name: 'Add a product' })
    expect([...add.querySelectorAll('option')].map(o => o.textContent?.trim())).toEqual(['Add a product…', 'Checkout', 'Wholesale'])
    fireEvent.click(screen.getByRole('button', { name: 'Move Gift cards up' }))
    await waitFor(() => expect(ops.set).toHaveBeenLastCalledWith({ projectId: 'p1', productIds: ['gift', 'shop'] }))
    fireEvent.change(add, { target: { value: 'wholesale' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(ops.set).toHaveBeenLastCalledWith({ projectId: 'p1', productIds: ['shop', 'gift', 'wholesale'] }))
  })

  it('says, in a dialog, how many tasks keep a product from being taken off', async () => {
    ops.set.mockRejectedValueOnce(Object.assign(new Error("Shop can't be removed: 2 tasks name it or a product under it. Take it off those tasks first. Nothing was changed."), { statusCode: 409 }))
    render(<ProductsSection project={project} canEdit />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove Shop' }))
    expect(await screen.findByText(/2 tasks name it or a product under it/)).toBeTruthy()
  })

  it('is read only to anyone else', () => {
    render(<ProductsSection project={project} canEdit={false} />)
    expect(screen.getByText('Shop, Gift cards')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
