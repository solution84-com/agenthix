import { useParams } from 'react-router'
import { ProductScreen } from '../components/ProductScreen'

/** A product opened beside the product tree: who works on it, its plan and its child products. */
export function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>()
  return <ProductScreen slug={slug} />
}
