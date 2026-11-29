// @vitest-environment jsdom
/** A name the Files tree cuts with … shows in full at once, in the design system's tooltip; a name that fits shows none. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const uiLucideReactPath = vi.hoisted(() => {
  const uiEntry = require.resolve('@agenthix/ui/projects')
  return require('node:module').createRequire(uiEntry).resolve('lucide-react')
})
vi.mock(uiLucideReactPath, async (importOriginal) => {
  const icon = () => null
  return { ...(await importOriginal<object>()), File: icon, FileImage: icon, FileText: icon, Folder: icon }
})
vi.mock('../filesToolData', () => ({
  useFolder: () => ({
    data: [{ name: 'a-very-long-quarterly-report-final-v2.md' }, { name: 'short.md' }],
    isLoading: false, error: null, refetch: vi.fn(async () => ({})),
  }),
}))

import { FolderTree } from '../FolderTree'

const LONG = 'a-very-long-quarterly-report-final-v2.md'
const target = { ownerType: 'user' as const, ownerId: 'u1', workspaceId: 'w1' }

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.textContent === LONG ? 400 : 50
  })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100)
  render(<FolderTree target={target} selected={null} onOpenFile={vi.fn()} />)
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const row = (name: string) => screen.getByRole('button', { name }) as HTMLElement

describe('the Files tree row names', () => {
  it('carries no browser title, which waits a second or two', () => {
    expect(row(LONG).getAttribute('title')).toBeNull()
  })

  it('shows a cut name in the tooltip on hover and on keyboard focus', () => {
    fireEvent.mouseEnter(row(LONG))
    expect(screen.getByTestId('tooltip').textContent).toBe(LONG)
    fireEvent.mouseLeave(row(LONG))
    expect(screen.queryByTestId('tooltip')).toBeNull()
    fireEvent.focus(row(LONG))
    expect(screen.getByTestId('tooltip').textContent).toBe(LONG)
  })

  it('shows no tooltip for a name that fits', () => {
    fireEvent.mouseEnter(row('short.md'))
    fireEvent.focus(row('short.md'))
    expect(screen.queryByTestId('tooltip')).toBeNull()
  })
})
