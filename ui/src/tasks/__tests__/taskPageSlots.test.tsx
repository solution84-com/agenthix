/** What a task's page can be given beyond hq's own: its actions in the Details, its tabs in another order, and what can be done with a comment. */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { TaskComment } from '../TaskComment'
import { TaskInTool } from '../TaskInTool'
import { TaskTabs } from '../TaskTabs'

afterEach(cleanup)

const page = { title: <h1>T</h1>, description: null, now: null, tabs: null, details: <p>fields</p> }

describe('a task’s page with no header', () => {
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

describe('the tabs', () => {
  const names = () => screen.getAllByRole('tab').map(t => t.textContent)
  const content = { activity: <p>log</p>, comments: <p>talk</p>, session: <p>work</p> }
  it('open on Activity, unless others are put first', () => {
    render(<TaskTabs {...content} />)
    expect(names()).toEqual(['Activity', 'Comments', 'Runs'])
    expect(screen.getByText('log')).toBeTruthy()
    cleanup()
    render(<TaskTabs {...content} order={['comments']} />)
    expect(names()).toEqual(['Comments', 'Activity', 'Runs'])
    expect(screen.getByText('talk')).toBeTruthy()
  })
  it('never show one that isn’t there, though it is named first', () => {
    render(<TaskTabs {...content} order={['runs', 'comments']} noRuns />)
    expect(names()).toEqual(['Comments', 'Activity'])
  })
})

describe('a comment', () => {
  it('says whose request an agent answered, and holds what can be done with it', () => {
    render(<TaskComment now={new Date()} aside={<button>Resolve</button>} comment={{ id: 'c', content: 'Done.', createdAt: new Date(), authorType: 'AGENT', agentName: 'Juniper', agentFor: 'Ada' }} />)
    expect(screen.getByText('Juniper, for Ada')).toBeTruthy()
    expect(screen.getByText('Resolve')).toBeTruthy()
    expect(screen.queryByText('Reply')).toBeNull()
  })
})
