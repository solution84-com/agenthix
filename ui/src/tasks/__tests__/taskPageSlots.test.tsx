/** What a task's page can be given beyond hq's own: its actions in the Details, its tabs, and what can be done with a comment. */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { TaskComment } from '../TaskComment'
import { TaskInTool } from '../TaskInTool'
import { TaskTabs } from '../TaskTabs'

afterEach(cleanup)

const page = { title: <h1>T</h1>, description: null, now: null, tabs: null, details: <p>fields</p> }

describe('a task’s page with no header @SC-2444', () => {
  it('has its actions kept in view, outside the Details a narrow page folds, which leave room for them', () => {
    render(<TaskInTool {...page} actions={<button>Run</button>} />)
    const actions = screen.getByTestId('task-actions')
    const details = screen.getByRole('complementary', { name: 'Details' })
    expect(details.contains(actions)).toBe(false)
    expect(details.className).toContain('pt-[69px]')
    expect(actions.className).toContain('sticky')
    expect(within(actions).getByText('Run')).toBeTruthy()
  })
  it('leaves no room for them where there are none', () => {
    render(<TaskInTool {...page} actions={false} />)
    expect(screen.queryByTestId('task-actions')).toBeNull()
    expect(screen.getByRole('complementary', { name: 'Details' }).className).not.toContain('pt-[69px]')
  })
})

describe('the tabs @SC-2444', () => {
  const names = () => screen.getAllByRole('tab').map(t => t.textContent)
  const content = { activity: <p>log</p>, comments: <p>talk</p>, session: <p>work</p> }
  it('open on Comments, whatever else there is', () => {
    render(<TaskTabs {...content} />)
    expect(names()).toEqual(['Comments', 'Activity', 'Runs'])
    expect(screen.getByText('talk')).toBeTruthy()
  })
  it('are named for the whole record, not for some of them @SC-2119', () => {
    render(<TaskTabs {...content} files={<p>files</p>} />)
    expect(screen.getByRole('tablist', { name: "The task's record" })).toBeTruthy()
  })
  it('never show one that isn’t there, though the address names it', () => {
    render(<TaskTabs {...content} noRuns tab="runs" />)
    expect(names()).toEqual(['Comments', 'Activity'])
    expect(screen.getByText('talk')).toBeTruthy()
  })
})

describe('a comment', () => {
  it('says whose request an agent answered, and holds what can be done with it', () => {
    render(<TaskComment now={new Date()} aside={<button>Resolve</button>} comment={{ id: 'c', content: 'Done.', createdAt: new Date(), authorType: 'AGENT', agentName: 'Juniper', agentFor: 'Ada' }} />)
    expect(screen.getByText('Juniper, for Ada')).toBeTruthy()
    expect(screen.getByText('Resolve')).toBeTruthy()
    expect(screen.queryByText('Reply')).toBeNull()
  })

  it('@SC-2524 is no card: its line holds who, Agent, when and what can be done; its words are under it, flush', () => {
    render(<TaskComment now={new Date()} aside={<button>Resolve</button>} comment={{ id: 'c', content: 'Done.', createdAt: new Date(), authorType: 'AGENT', agentName: 'Juniper' }} />)
    const head = screen.getByText('Juniper').parentElement!
    expect(head.className).not.toContain('border')
    expect(head.textContent).toContain('Agent')
    expect(head.contains(screen.getByText('Resolve'))).toBe(true)
    expect(head.contains(screen.getByText('Done.'))).toBe(false)
    expect(head.parentElement!.className).not.toContain('border')
  })

  it('@SC-2524 drawn bare, for an editor that is a box of its own, has no card round it', () => {
    render(<TaskComment bare now={new Date()} comment={{ id: 'c', content: 'Done.', createdAt: new Date(), authorType: 'USER', userName: 'Ada' }} />)
    expect(screen.getByText('Ada').parentElement!.className).not.toContain('border-b')
  })
})
