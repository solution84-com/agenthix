// @vitest-environment jsdom
/** A place's Overview carries its pin right of its title when the place has one: an agent's (owner's decision, 5 Dec). */
import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { PlaceOverview } from '../PlaceOverview'
import { testPlace } from '../../__tests__/placeFixture'

afterEach(cleanup)

describe('a place’s Overview title @SC-1024', () => {
  it('with a pin: the place’s name as the title, the pin just after it', () => {
    render(<PlaceOverview place={testPlace({ name: 'Kernel', titlePin: <button type="button" aria-label="Pin Kernel" /> })} onOpenTool={() => {}} />)
    const title = screen.getByRole('heading', { level: 1, name: 'Kernel' })
    expect(title.nextElementSibling).toBe(screen.getByRole('button', { name: 'Pin Kernel' }))
  })

  it('without one: no title of its own, as before', () => {
    render(<PlaceOverview place={testPlace()} onOpenTool={() => {}} />)
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
  })
})
