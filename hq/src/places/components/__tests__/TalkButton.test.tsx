// @vitest-environment jsdom
/** The screen bar's *Talk about <place>* gives way to the breadcrumb (spaces screens N18; design review 2, S2). */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('react-router', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../../../dock/DockContext', () => ({ useDock: () => null }))

import { TalkButton } from '../TalkButton'

describe('Talk about a place, in the screen bar', () => {
  it('shrinks with the bar and cuts a long name, keeping the whole of it as its name and tooltip', () => {
    const label = 'Talk about Review design two quarterly reconciliation'
    render(<TalkButton place={{ homePath: '/projects/RDT', basePath: '/projects/RDT', talkLabel: label, sessionLocation: null } as never} />)
    const button = screen.getByRole('button', { name: label })
    expect(button.className).toMatch(/\bmin-w-0\b/)
    expect(button.className).toMatch(/\bmax-w-full\b/)
    expect(button.getAttribute('title')).toBe(label)
    const words = screen.getByText(label)
    expect(words.className).toMatch(/\btruncate\b/)
    expect(words.className).toMatch(/\bmin-w-0\b/)
  })
})
