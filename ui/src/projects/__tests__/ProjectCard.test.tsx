import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { ProjectCard } from '../ProjectCard'

const Link = ({ children, to, onClick, ...rest }: { children: ReactNode; to: string; onClick?: () => void }) => (
  <a href={to} onClick={(e) => { e.preventDefault(); onClick?.() }} {...rest}>{children}</a>
)
const card = () => screen.getByTestId('project-card')
const row = () => screen.getByTestId('project-card-row')

describe('the project card', () => {
  it('shows its facts in one line of text, on the card and on the phone’s row, wrapped rather than cut (N13)', () => {
    render(<ProjectCard project={{ id: 'p', name: 'Launch costing', description: 'Costs', facts: ['Ongoing', 'Open to the space', "You're a member"] }} />)
    for (const where of [card(), row()]) {
      const facts = within(where).getByTestId('project-facts')
      expect(facts.textContent).toBe("Ongoing · Open to the space · You're a member")
      expect(facts.className).not.toMatch(/\b(truncate|line-clamp-\d)\b/)
    }
  })

  it('shows nothing for a missing description, keeping the card its height', () => {
    render(<ProjectCard project={{ id: 'p', name: 'A', description: null }} />)
    expect(screen.queryByText('No description')).toBeNull()
    expect(card().querySelector('p')!.textContent).toBe('')
    expect(card().querySelector('p')!.className).toMatch(/min-h-\[2lh\]/)
  })

  it('says No open tasks when nothing is counted, so its words are not taken for who can open it (one sense of open each)', () => {
    render(<ProjectCard project={{ id: 'p', name: 'A', counts: { needsYou: 0, running: 0, open: 0 } }} />)
    expect(within(card()).getByTestId('project-state').textContent).toBe('No open tasks')
    expect(screen.queryByText('Nothing open')).toBeNull()
  })

  it('draws its action on a row of its own under the state line, keeps the card’s chevron for a member, and a press does not open the card', () => {
    const opened = vi.fn()
    const onPress = vi.fn()
    render(
      <ProjectCard
        as={Link} to="/projects/COST" onClick={opened}
        project={{ id: 'p', name: 'Launch costing', action: { label: 'Move…', name: 'Move Launch costing to another space…', onPress } }}
      />,
    )
    // The whole card opens the project: a chevron, with no word beside the access words' "Open to …".
    expect(within(card()).getByTestId('project-card-opens')).toBeTruthy()
    expect(within(card()).queryByText(/Open/)).toBeNull()
    const actions = within(card()).getByTestId('project-card-actions')
    expect(actions.contains(within(card()).getByTestId('project-state'))).toBe(false)
    const [onCard, onRow] = screen.getAllByRole('button', { name: 'Move Launch costing to another space…' })
    fireEvent.click(onCard)
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(opened).not.toHaveBeenCalled()
    expect(onCard.className).toBe(within(card()).getAllByRole('button')[0].className)
    // On a phone's row its buttons are 44 px tall (DESIGN-SYSTEM.md, Sizes).
    expect(onRow.className).toMatch(/\bmin-h-11\b/)
  })

  it('draws Join and the action at one size, together on their own row, so the state line is not crushed beside them', () => {
    render(<ProjectCard project={{ id: 'p', name: 'A', notJoined: true, onJoin: vi.fn(), counts: { needsYou: 0, running: 0, open: 0 }, action: { label: 'Move…', onPress: vi.fn() } }} />)
    const actions = within(card()).getByTestId('project-card-actions')
    const [join, move] = within(actions).getAllByRole('button')
    expect(join.textContent).toBe('Join')
    expect(move.className).toBe(join.className)
    expect(actions.contains(within(card()).getByTestId('project-state'))).toBe(false)
    expect(within(card()).queryByTestId('project-card-opens')).toBeNull()
  })

  it('keeps Join beside the state line when it is the only button', () => {
    render(<ProjectCard project={{ id: 'p', name: 'A', notJoined: true, onJoin: vi.fn() }} />)
    expect(within(card()).queryByTestId('project-card-actions')).toBeNull()
    expect(within(card()).getByRole('button', { name: 'Join' })).toBeTruthy()
  })
})
