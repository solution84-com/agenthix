// @vitest-environment jsdom
/** A version history that could not be read says so with no count beside it: 0 would say there are none. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({ read: {} as { data?: unknown; error?: unknown } }))
vi.mock('wasp/client/operations', () => ({
  getAssetVersions: 'getAssetVersions',
  useQuery: () => ({ data: h.read.data, error: h.read.error ?? null, dataUpdatedAt: Date.now(), refetch: vi.fn() }),
}))
vi.mock('../../../components/AssetFiles', () => ({ AssetFiles: () => null }))
vi.mock('../dialogs/MoveDialog', () => ({ MoveDialog: () => null }))
vi.mock('../dialogs/OnPurposeDialog', () => ({ OnPurposeDialog: () => null }))

import { VersionsSection } from '../sections/VersionsSection'
import { READ_FAILURES } from '../../../../shared/testing/readFailures'

const page = { assetId: 'a1', names: {}, can: { update: false }, builtIn: false, kind: 'skill', title: 'Review', version: '1.0.0' } as never
const show = () => render(<VersionsSection page={page} onChanged={vi.fn()} />)
const heading = () => screen.getByRole('heading').parentElement!.textContent

afterEach(cleanup)

describe('an asset’s Versions @SC-1929', () => {
  it.each(READ_FAILURES)('%s: no count, and what is true', (_, error, words) => {
    h.read = { error }
    show()
    expect(heading()).toBe('Versions')
    expect(screen.getByRole('status').textContent).toContain(words)
  })

  it('shows no count while it is read, and the count once it is', () => {
    h.read = {}
    show()
    expect(heading()).toBe('Versions')
    cleanup()
    h.read = { data: { versions: [], history: [] } }
    show()
    expect(heading()).toBe('Versions0')
  })
})
