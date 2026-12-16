import { describe, expect, it } from 'vitest'
import { forestOrder, parentRefusal, productForest, selfAndAncestors, subtreeIds, underAny } from '../productTree'

// Fernhill's two trees (the product tree's rule 2): Shop, with Storefront, Checkout, Mobile app and Delivery; and Gift cards.
const all = [
  { id: 'shop', name: 'Shop', parentId: null },
  { id: 'storefront', name: 'Storefront', parentId: 'shop' },
  { id: 'checkout', name: 'Checkout', parentId: 'shop' },
  { id: 'mobile', name: 'Mobile app', parentId: 'shop' },
  { id: 'delivery', name: 'Delivery', parentId: 'shop' },
  { id: 'gift', name: 'Gift cards', parentId: null },
  { id: 'gift-web', name: 'Gift cards on the web', parentId: 'gift' },
]

describe('product trees @SC-2505 @SC-2508', () => {
  it('a product and everything under it', () => {
    expect([...subtreeIds(all, 'shop')].sort()).toEqual(['checkout', 'delivery', 'mobile', 'shop', 'storefront'])
    expect([...subtreeIds(all, 'checkout')]).toEqual(['checkout'])
  })

  it('a task naming Checkout rolls up to Shop (rule 10)', () => {
    expect(selfAndAncestors(all, 'checkout')).toEqual(['checkout', 'shop'])
  })

  it('refuses a parent whose chain reaches the product, in the spec\'s words (rule 1)', () => {
    const tree = [...all, { id: 'gift', name: 'Gift cards', parentId: null }]
    const moved = tree.map(p => (p.id === 'storefront' ? { ...p, parentId: 'gift' } : p))
    expect(parentRefusal(moved, 'gift', 'storefront')).toBe('Gift cards can\'t sit under Storefront: Storefront is already under Gift cards.')
    expect(parentRefusal(all, 'shop', 'shop')).toBe('Shop can\'t sit under itself.')
    expect(parentRefusal(all, 'gift', 'checkout')).toBeNull()
  })

  it('draws each tree by name, children beneath', () => {
    expect(productForest(all)).toEqual([
      { id: 'gift', name: 'Gift cards', children: [{ id: 'gift-web', name: 'Gift cards on the web', children: [] }] },
      {
        id: 'shop', name: 'Shop', children: [
          { id: 'checkout', name: 'Checkout', children: [] }, { id: 'delivery', name: 'Delivery', children: [] },
          { id: 'mobile', name: 'Mobile app', children: [] }, { id: 'storefront', name: 'Storefront', children: [] },
        ],
      },
    ])
  })

  it('each of several products and what is under any of them, once', () => {
    expect([...underAny(all, ['gift', 'gift-web', 'checkout'])].sort()).toEqual(['checkout', 'gift', 'gift-web'])
  })

  it('orders every product as its tree draws it', () => {
    expect(forestOrder(all)).toEqual(['gift', 'gift-web', 'shop', 'checkout', 'delivery', 'mobile', 'storefront'])
  })
})
