import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Plus } from 'lucide-react'
import { useQuery, getProducts, getUserSettings } from 'wasp/client/operations'
import { Button, FOCUS_RING, FOCUS_RING_INSET, ROW_CHOSEN, ROW_ITEM } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { AppLayout } from '../../shared/layouts/AppLayout'
import { MoreMenu } from '../../org/components/menus'
import { GroupDialog } from './GroupDialog'
import { DeleteProductDialog } from './DeleteProductDialog'
import type { Group } from './groupKinds'
import { productForest, type ProductTreeNode } from '../productTree'
import { ProductPageBody } from './ProductPageBody'
import { NOT_FOUND_CRUMB, NotFound } from '../../notFound/NotFound'
import { noRecord } from '../../notFound/notFoundWords'

type Listed = Group & { parentId: string | null }

/**
 * Organisation › Products: the product tree, boxed at the page's left in place of a flat list; choosing a product
 * changes only the page beside it. On a small screen the tree or the product opened, not both.
 */
export function ProductScreen({ slug }: { slug?: string }) {
  const navigate = useNavigate()
  const products = useQuery(getProducts)
  const read = useBackgroundRead(products, { what: 'The products' })
  const { data: me } = useQuery(getUserSettings)
  const isAdmin = me?.role === 'ADMIN'
  const [dialog, setDialog] = useState<'new' | 'edit' | 'delete' | null>(null)
  const listed = (products.data ?? []) as Listed[]
  const opened = listed.find(p => p.slug === slug)
  const missing = !!slug && !opened && !products.isLoading && !read.failedWithoutData
  const forest = productForest(listed.map(p => ({ id: p.id, name: p.name, parentId: p.parentId })))
  const bySlug = new Map(listed.map(p => [p.id, p]))

  const crumbs = [{ label: 'Organisation', href: '/org' }, opened || missing ? { label: 'Products', href: '/products' } : { label: 'Products' }, ...(opened ? [{ label: opened.name }] : missing ? [NOT_FOUND_CRUMB] : [])]
  return (
    <AppLayout breadcrumbs={crumbs}>
      <div className="grid grid-cols-1 gap-8 px-4 py-6 lg:grid-cols-[20rem_1fr] lg:px-8">
        <div className={slug ? 'hidden lg:block' : ''}>
          <div className="mb-3 flex items-center justify-between">
            <h1 className="text-h2 font-medium text-text-primary">Products</h1>
            {isAdmin && <Button leadingIcon={<Plus size={14} />} onClick={() => setDialog('new')}>New</Button>}
          </div>
          {products.isLoading && <p className="text-small text-text-muted">Loading…</p>}
          {read.nudge}
          {!products.isLoading && !read.failedWithoutData && listed.length === 0 && <p className="text-small text-text-muted">What the organisation makes. None yet.</p>}
          {forest.length > 0 && (
            <nav aria-label="Product tree" className="rounded-xl border border-border bg-card p-2">
              <Tree nodes={forest} depth={0} chosen={opened?.id} listed={bySlug} />
            </nav>
          )}
          <p className="mt-3 text-small text-text-muted">Programs are the same list, with a goal: <Link to="/programs" className={`rounded text-link hover:underline ${FOCUS_RING}`}>Programs ›</Link></p>
        </div>
        <div className={slug ? '' : 'hidden lg:block'}>
          {missing && (
            <NotFound words={noRecord('product', slug)} />
          )}
          {!slug && <p className="hidden text-body text-text-muted lg:block">Choose a product to see who works on it and what is planned for it.</p>}
          {opened && (
            <>
              <Link to="/products" className={`mb-2 inline-block rounded text-small text-link hover:underline lg:hidden ${FOCUS_RING}`}>‹ Products</Link>
              <div className="flex items-start justify-between gap-3">
                <h2 className="truncate text-h1 font-medium text-text-primary">{opened.name}</h2>
                {isAdmin && (
                  <MoreMenu items={[
                    { label: 'Settings', onSelect: () => setDialog('edit') },
                    { label: 'Delete the product', danger: true, separatorBefore: true, onSelect: () => setDialog('delete') },
                  ]} />
                )}
              </div>
              <ProductPageBody slug={opened.slug} />
            </>
          )}
        </div>
      </div>
      <GroupDialog kind="product" open={dialog === 'new' || dialog === 'edit'} group={dialog === 'edit' ? opened : undefined} onClose={() => setDialog(null)} onSaved={s => navigate(`/products/${s}`)} />
      {opened && (
        <DeleteProductDialog product={opened} open={dialog === 'delete'} onClose={() => setDialog(null)} onDeleted={() => { setDialog(null); navigate('/products') }} />
      )}
    </AppLayout>
  )
}

function Tree({ nodes, depth, chosen, listed }: { nodes: ProductTreeNode[]; depth: number; chosen?: string; listed: Map<string, Listed> }) {
  return (
    <ul>
      {nodes.map((n) => {
        const p = listed.get(n.id)
        return (
          <li key={n.id}>
            <Link
              to={`/products/${p?.slug ?? ''}`} aria-current={n.id === chosen ? 'page' : undefined}
              style={{ paddingLeft: `${0.5 + depth}rem` }}
              className={`flex items-baseline gap-2 rounded-lg py-1.5 pr-2 text-body ${FOCUS_RING_INSET} ${n.id === chosen ? ROW_CHOSEN : ROW_ITEM}`}
            >
              <span className={`min-w-0 truncate ${p?.status === 'sunset' ? 'text-text-muted' : ''}`}>{n.name}</span>
              {p?.status === 'sunset' && <span className="shrink-0 text-micro text-text-muted">Retired</span>}
            </Link>
            {n.children.length > 0 && <Tree nodes={n.children} depth={depth + 1} chosen={chosen} listed={listed} />}
          </li>
        )
      })}
    </ul>
  )
}
