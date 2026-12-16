/**
 * The organisation's product trees: a product may have a parent, so a tree is a
 * product with no parent and everything under it. Pure: the services load every product's id and parent once (an
 * organisation has few) and ask these.
 */
export type ProductNode = { id: string; name: string; parentId: string | null }

function childrenOf(all: readonly ProductNode[]): Map<string, ProductNode[]> {
  const children = new Map<string, ProductNode[]>()
  for (const p of all) {
    if (p.parentId === null) continue
    children.set(p.parentId, [...(children.get(p.parentId) ?? []), p])
  }
  return children
}

/** The product and every product under it, at any depth. */
export function subtreeIds(all: readonly ProductNode[], rootId: string): Set<string> {
  const children = childrenOf(all)
  const found = new Set<string>([rootId])
  const queue = [rootId]
  while (queue.length > 0) {
    for (const c of children.get(queue.shift()!) ?? []) {
      if (found.has(c.id)) continue
      found.add(c.id)
      queue.push(c.id)
    }
  }
  return found
}

/** Each of these products and every product under any of them. */
export function underAny(all: readonly ProductNode[], ids: Iterable<string>): Set<string> {
  const found = new Set<string>()
  for (const id of ids) for (const s of subtreeIds(all, id)) found.add(s)
  return found
}

/** The product and every product above it, nearest first: where a task naming it rolls up. */
export function selfAndAncestors(all: readonly ProductNode[], id: string): string[] {
  const byId = new Map(all.map(p => [p.id, p]))
  const chain: string[] = []
  let at = byId.get(id)
  while (at && !chain.includes(at.id)) {
    chain.push(at.id)
    at = at.parentId ? byId.get(at.parentId) : undefined
  }
  return chain
}

/**
 * The refusal for putting `productId` under `parentId` when the parent's chain already reaches it, or null:
 * "Gift cards can't sit under Storefront: Storefront is already under Gift cards."
 */
export function parentRefusal(all: readonly ProductNode[], productId: string, parentId: string): string | null {
  const byId = new Map(all.map(p => [p.id, p]))
  const name = (id: string) => byId.get(id)?.name ?? 'That product'
  if (parentId === productId) return `${name(productId)} can't sit under itself.`
  if (!subtreeIds(all, productId).has(parentId)) return null
  return `${name(productId)} can't sit under ${name(parentId)}: ${name(parentId)} is already under ${name(productId)}.`
}

export type ProductTreeNode = { id: string; name: string; children: ProductTreeNode[] }

/** The trees the products make, each level by name; a product whose parent is not among them is a root. */
export function productForest(all: readonly ProductNode[]): ProductTreeNode[] {
  const ids = new Set(all.map(p => p.id))
  const children = childrenOf(all)
  const byName = (a: ProductNode, b: ProductNode) => a.name.localeCompare(b.name)
  const build = (p: ProductNode, seen: Set<string>): ProductTreeNode => ({
    id: p.id, name: p.name,
    children: (children.get(p.id) ?? []).filter(c => !seen.has(c.id)).sort(byName).map(c => build(c, new Set([...seen, c.id]))),
  })
  return all.filter(p => p.parentId === null || !ids.has(p.parentId)).sort(byName).map(p => build(p, new Set([p.id])))
}

/** Every product in the order its tree draws it: each tree by name, each product before what is under it. */
export function forestOrder(all: readonly ProductNode[]): string[] {
  const out: string[] = []
  const walk = (n: ProductTreeNode) => { out.push(n.id); n.children.forEach(walk) }
  productForest(all).forEach(walk)
  return out
}
