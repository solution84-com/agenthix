// @vitest-environment jsdom
/** Your space's one menu marks a row current only when the address is that row's (design-2 S2, L4, P5). */
import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../../chat/useChatPlace', () => ({ useChatPlace: () => ({ name: 'Your space' }) }))
vi.mock('../../../../places/placeNav', () => ({
  placeNavOf: (_place: unknown, current: string) => ({
    kind: 'space', id: null, name: 'Your space', homePath: '/space', avatarUrl: null, current,
    sections: [{ id: 'overview', label: 'Overview', href: '/space', group: null }],
  }),
}))

import { useYourSpaceNav } from '../yourSpaceMenu'

describe('useYourSpaceNav', () => {
  it('away from Your space (no section in the address), no row is current: never Overview by default', () => {
    expect(renderHook(() => useYourSpaceNav('')).result.current?.current).toBe('')
  })

  it('on one of its sections, that section is current', () => {
    expect(renderHook(() => useYourSpaceNav('projects')).result.current?.current).toBe('projects')
  })
})
