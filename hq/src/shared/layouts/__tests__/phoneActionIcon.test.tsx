// @vitest-environment jsdom
/** A row of the phone's ⋯ may carry an icon by name, kept through publishing (navigation P20: the Pin row's pin). */
import React from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { PhoneActionsProvider, usePhoneActions, usePublishedPhoneActions, type PhoneAction } from '../phoneActions'
import { PhoneActionsMenu } from '../PhoneActionsMenu'

function Screen({ actions }: { actions: PhoneAction[] }) {
  usePhoneActions(actions)
  return null
}
function Menu() {
  return <PhoneActionsMenu actions={usePublishedPhoneActions()} />
}

describe('an icon on a row of the phone’s ⋯', () => {
  it('draws the pin before Pin and the crossed-out pin before Unpin, and none on a row without one', () => {
    render(
      <PhoneActionsProvider>
        <Screen actions={[{ label: 'New task', onSelect: () => {} }, { label: 'Pin Roadmap', icon: 'pin', onSelect: () => {} }, { label: 'Unpin Ops', icon: 'unpin', onSelect: () => {} }]} />
        <Menu />
      </PhoneActionsProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Actions for this screen' }))
    const menu = screen.getByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: 'Pin Roadmap' }).querySelector('[data-icon="pin"]')).toBeTruthy()
    expect(within(menu).getByRole('menuitem', { name: 'Unpin Ops' }).querySelector('[data-icon="unpin"]')).toBeTruthy()
    expect(within(menu).getByRole('menuitem', { name: 'New task' }).querySelector('[data-icon]')).toBeNull()
  })
})
