// @vitest-environment jsdom
/** Your space has one mark, wherever it is drawn and whoever looks. */
import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'

const seeds = vi.hoisted(() => [] as string[])
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'u-dana' } }) }))
vi.mock('@agenthix/ui/primitives', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@agenthix/ui/primitives')>()),
  PlaceAvatar: ({ id }: { id: string }) => { seeds.push(id); return null },
}))

import { PlaceNavAvatar } from '../PlacePanel'
import { spaceMarkId, YOUR_SPACE_MARK } from '../spaceNav'
import type { PlaceNav } from '../../../layouts/placeNavTypes'

const nav = (kind: PlaceNav['kind'], id: string | null, homePath: string): PlaceNav =>
  ({ kind, id, name: 'Your space', homePath, avatarUrl: null, sections: [], current: 'overview' })

describe('Your space’s mark', () => {
  it('is drawn from one seed in the switcher, as a space’s menu and as the Personal place', () => {
    seeds.length = 0
    render(<PlaceNavAvatar nav={nav('space', null, '/space')} size="sm" />)
    render(<PlaceNavAvatar nav={nav('spaceGroup', 'space-of-dana', '/space')} size="sm" />)
    seeds.push(spaceMarkId({ kind: 'PERSON', id: 'space-of-dana' }))
    expect(seeds).toEqual([YOUR_SPACE_MARK, YOUR_SPACE_MARK, YOUR_SPACE_MARK])
  })

  it('leaves a team space’s mark its own', () => {
    seeds.length = 0
    render(<PlaceNavAvatar nav={nav('spaceGroup', 's-fin', '/spaces/finance')} size="sm" />)
    expect(seeds).toEqual(['s-fin'])
    expect(spaceMarkId({ kind: 'TEAM', id: 's-fin' })).toBe('s-fin')
  })
})
