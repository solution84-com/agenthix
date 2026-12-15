// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { NAME_DEFAULT_PX } from '@agenthix/ui/timeline'
import { useNameWidth } from '../useNameWidth'

beforeEach(() => window.localStorage.clear())

describe('the width of a timeline’s names @SC-566', () => {
  it('starts wide enough for an ordinary name, and is as the person left it the next time', () => {
    const first = renderHook(() => useNameWidth())
    expect(first.result.current[0]).toBe(NAME_DEFAULT_PX)
    act(() => first.result.current[1](420, true))
    expect(renderHook(() => useNameWidth()).result.current[0]).toBe(420)
  })

  it('follows a drag without keeping each step of it', () => {
    const { result } = renderHook(() => useNameWidth())
    act(() => result.current[1](300, false))
    expect(result.current[0]).toBe(300)
    expect(renderHook(() => useNameWidth()).result.current[0]).toBe(NAME_DEFAULT_PX)
  })
})
