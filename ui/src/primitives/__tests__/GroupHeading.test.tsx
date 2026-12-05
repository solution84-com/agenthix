import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { GROUP_HEADING_WORDS, GroupHeading } from '../GroupHeading'
import { MenuHeading } from '../Menus'
import { PanelGroupHeading } from '../PanelItem'
import { FilesGroupHeading } from '../../projects/FilesToolParts'

const words = GROUP_HEADING_WORDS.split(' ')
const hasWords = (el: Element) => words.every((w) => el.classList.contains(w))

describe('one group heading', () => {
  it('draws the shared words at the level asked, with the caller\'s own spacing', () => {
    render(<GroupHeading as="h4" className="px-2 pt-3">Today</GroupHeading>)
    const h = screen.getByRole('heading', { level: 4, name: 'Today' })
    expect(hasWords(h)).toBe(true)
    expect(h.classList.contains('pt-3')).toBe(true)
  })

  it('is the words of a menu\'s heading, a Files tool\'s group and a panel\'s group', () => {
    render(<><MenuHeading label="Sort" /><FilesGroupHeading count={2}>Sections</FilesGroupHeading><PanelGroupHeading label="Earlier" /></>)
    expect(hasWords(screen.getByText('Sort'))).toBe(true)
    expect(hasWords(screen.getByRole('heading', { level: 4 }))).toBe(true)
    expect(hasWords(screen.getByRole('heading', { level: 3, name: 'Earlier' }))).toBe(true)
  })
})
