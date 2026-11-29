import { useSearchParams } from 'react-router'
import { getFileComments, useQuery } from 'wasp/client/operations'
import type { SiteFileRef } from '@agenthix/core'
import { withViewer, type ViewerTarget } from '../../storage/pages/viewer/viewerAddress'
import { commentTargetOf } from '../commentWords'
import type { FileCommentsResult } from '../reading'

/**
 * *Comments · n* on a file opened in the Files tool (comments spec section 6): its open comments, and opening the file
 * in the full-screen view in Comments mode (the viewer's address, as every opening writes it). Only for a place's
 * file; hq answers only someone who sees it, and the button is left out when it does not answer.
 */
export function useCommentsButton(ref: SiteFileRef | null): { count: number; onOpen: () => void } | undefined {
  const [, setParams] = useSearchParams()
  const target: ViewerTarget | null = ref && ref.space === 'place' && !ref.commit ? { kind: 'file', ref, placePath: null, from: { kind: 'page' }, panel: 'comments' } : null
  const file = target ? commentTargetOf(target) : null
  const { data, error } = useQuery(getFileComments, { file: file! }, { enabled: !!file })
  if (!target || !file || error) return undefined
  const open = (data as FileCommentsResult | undefined)?.open
  return {
    count: Array.isArray(open) ? open.length : 0,
    onOpen: () => setParams(prev => new URLSearchParams(withViewer(prev.toString(), target))),
  }
}
