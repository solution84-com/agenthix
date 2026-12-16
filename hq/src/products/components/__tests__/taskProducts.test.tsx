// @vitest-environment jsdom
/** A task's products on its page and in New task (rule 7): several allowed, from the project's products and those under them. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))

const ops = vi.hoisted(() => ({ data: {} as Record<string, unknown>, save: vi.fn(async (_a: unknown) => ({ productIds: [] })) }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (q: string) => ({ data: ops.data[q], isLoading: false, error: null, dataUpdatedAt: Date.now(), refetch: vi.fn() }),
  useAction: (a: unknown) => a,
  getProjectProducts: 'getProjectProducts', setTaskProducts: ops.save,
}))

import { TaskProductsFact } from '../TaskProductsFact'
import { NewTaskProducts } from '../NewTaskProducts'

const node = (id: string, name: string, children: unknown[] = [], status = 'active') => ({ id, name, children, status })
const change = (_what: string, work: () => Promise<unknown>) => void work()
const fact = (over: Partial<React.ComponentProps<typeof TaskProductsFact>> = {}) => render(
  <MemoryRouter>
    <TaskProductsFact task={{ id: 't1', projectId: 'p1', productIds: ['checkout'] }} project={{ name: 'Shop', key: 'SHOP' }} admin change={change} onChanged={vi.fn()} {...over} />
  </MemoryRouter>,
)
beforeEach(() => {
  ops.save.mockClear()
  ops.data = { getProjectProducts: { products: [node('shop', 'Shop', [node('checkout', 'Checkout'), node('storefront', 'Storefront')]), node('old', 'Old till', [], 'sunset')] } }
})
afterEach(cleanup)

describe("a task's products @SC-2513", () => {
  it('names each, takes one off, and adds another from the project\'s products or under them, never a retired one', () => {
    fact()
    expect(screen.getByText('Checkout')).toBeTruthy()
    const add = screen.getByRole('combobox', { name: 'Add a product' })
    expect([...add.querySelectorAll('option')].map(o => o.textContent?.trim())).toEqual(['Add another…', 'Shop', 'Storefront'])
    fireEvent.change(add, { target: { value: 'storefront' } })
    expect(ops.save).toHaveBeenLastCalledWith({ taskId: 't1', productIds: ['checkout', 'storefront'] })
    fireEvent.click(screen.getByRole('button', { name: 'Take off Checkout' }))
    expect(ops.save).toHaveBeenLastCalledWith({ taskId: 't1', productIds: [] })
  })

  it('is text to who may not change it, and offers its admins Add products where the project works on none', () => {
    fact({ why: 'Planners and members change it' })
    expect(screen.getByText('Checkout')).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
    cleanup()
    ops.data = { getProjectProducts: { products: [] } }
    fact({ task: { id: 't1', projectId: 'p1', productIds: [] } })
    expect(screen.getByText(/Shop works on no products yet\./)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Add products' }).getAttribute('href')).toBe('/projects/SHOP?tool=settings')
    cleanup()
    fact({ task: { id: 't1', projectId: 'p1', productIds: [] }, admin: false })
    expect(screen.queryByRole('link', { name: 'Add products' })).toBeNull()
  })
})

describe('New task @SC-2512 @SC-2513', () => {
  it("starts with the project's one product, and none where it works on several", () => {
    const onChange = vi.fn()
    ops.data = { getProjectProducts: { products: [node('storefront', 'Storefront')] } }
    render(<NewTaskProducts projectId="p1" projectName="Spring launch" value={undefined} onChange={onChange} />)
    expect(screen.getByText('Storefront')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Take off Storefront' }))
    expect(onChange).toHaveBeenLastCalledWith([])
    cleanup()
    ops.data = { getProjectProducts: { products: [node('shop', 'Shop'), node('gift', 'Gift cards')] } }
    render(<NewTaskProducts projectId="p1" projectName="Shop" value={undefined} onChange={onChange} />)
    expect(screen.queryByRole('button', { name: /Take off/ })).toBeNull()
    fireEvent.change(screen.getByRole('combobox', { name: 'Add a product' }), { target: { value: 'gift' } })
    expect(onChange).toHaveBeenLastCalledWith(['gift'])
  })
})
