// @vitest-environment jsdom
import { beforeEach, describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

const mock = vi.hoisted(() => ({ data: undefined as unknown }))
vi.mock('wasp/client/operations', () => ({ useQuery: () => ({ data: mock.data }), getPlaceEnvironments: {} }))
vi.mock('../SecretsTool', () => ({ SECRETS_REFRESH_MS: 1000, SecretsTool: () => null }))

import { useSecretsTool } from '../useSecretsTool'

describe("a place's Vault section @SC-2117", () => {
  beforeEach(() => { mock.data = undefined })
  const entry = () => renderHook(() => useSecretsTool({ type: 'project', id: 'p1' })).result.current
  const environment = (over: object) => ({ name: 'x', secrets: 0, variables: 0, overdue: 0, dueSoon: 0, forComputers: null, ...over })

  it('counts what all the environments hold, and says what any of them must replace to who may', () => {
    const environments = [environment({ secrets: 2, variables: 1 }), environment({ secrets: 1, overdue: 1 })]
    mock.data = { mayChange: false, environments }
    expect(entry()).toMatchObject({ count: '4', tone: undefined })
    mock.data = { mayChange: true, environments }
    expect(entry()).toMatchObject({ count: '1 overdue', tone: 'needs' })
  })

  it('is labelled Vault, and keeps the id secrets that its addresses use', () => {
    const { result } = renderHook(() => useSecretsTool({ type: 'project', id: 'p1' }))
    expect(result.current).toMatchObject({ id: 'secrets', label: 'Vault' })
  })
})
