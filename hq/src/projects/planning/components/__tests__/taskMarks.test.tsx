// @vitest-environment jsdom
/** A task's type, key and At risk under its title (tasks.md T2): the pieces of a row, and no control. */
import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { TaskMarks } from '../task/TaskMarks'

afterEach(cleanup)

describe('a task’s marks under its title @SC-2444', () => {
  it('are its type, its key and At risk when it is, none of them a control', () => {
    render(<TaskMarks type={{ name: 'Initiative', kind: 'INITIATIVE' }} taskKey="GROW-12" atRisk="GROW-14 is due after it" />)
    const line = screen.getByTestId('task-marks')
    expect(line.textContent).toBe('InitiativeGROW-12At risk')
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('At risk').closest('[title]')?.getAttribute('title')).toBe('GROW-14 is due after it')
  })

  it('have no At risk for a task that is on track', () => {
    render(<TaskMarks type={{ name: 'Task', kind: 'TASK' }} taskKey="GROW-3" atRisk={null} />)
    expect(screen.getByTestId('task-marks').textContent).toBe('TaskGROW-3')
  })
})
