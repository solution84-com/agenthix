// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { withRunLink } from '../RunLink'

afterEach(cleanup)
const show = (words: { runId?: string }[]) => render(<MemoryRouter><p>{withRunLink('11:02', words)}</p></MemoryRouter>)

describe('run › beside a message an agent conversation’s run wrote', () => {
  it('links the run that wrote it, on the Runs screen', () => {
    show([{ runId: 'run-7' }])
    expect(screen.getByRole('link', { name: 'run ›' }).getAttribute('href')).toBe('/runs/run-7')
    expect(screen.getByText('11:02')).toBeTruthy()
  })

  it('adds nothing to a message no run is named on', () => {
    show([{}])
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('11:02')).toBeTruthy()
  })
})
