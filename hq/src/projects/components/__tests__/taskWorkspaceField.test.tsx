// @vitest-environment jsdom
/** A task's Code workspace (tasks.md T3a): None to start with, offered only where the project has one that uses Git. */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'

const answers = vi.hoisted(() => ({ value: undefined as unknown }))
vi.mock('wasp/client/operations', () => ({
  useQuery: () => ({ data: answers.value }),
  getTaskWorkspaces: 'getTaskWorkspaces',
}))

import { TaskWorkspaceField, TaskCodeWorkspaceFact, offersCodeWorkspace, taskWorkspaceHint } from '../TaskWorkspaceField'

afterEach(cleanup)

const shop = { id: 'w1', name: 'shop-app', git: true }
const docs = { id: 'w2', name: 'docs', git: false }
const site = { id: 'w3', name: 'site', git: true }
const select = () => screen.getByRole('combobox', { name: 'Code workspace' }) as HTMLSelectElement

describe('a new task’s Code workspace @SC-2444', () => {
  it('starts at None, even where the project has exactly one workspace that uses Git', () => {
    answers.value = { current: null, workspaces: [docs, shop] }
    render(<TaskWorkspaceField projectId="p1" value="" onChange={() => {}} />)
    expect(select().value).toBe('')
    expect(screen.getByRole('option', { name: 'None' })).toBeTruthy()
    expect(screen.getByTestId('task-workspace-hint').textContent).toBe('If this task changes code, choose shop-app.')
  })

  it('offers only the workspaces that use Git, and says what choosing one means', () => {
    answers.value = { current: null, workspaces: [docs, shop, site] }
    const onChange = vi.fn()
    const { rerender } = render(<TaskWorkspaceField projectId="p1" value="" onChange={onChange} />)
    expect(Array.from(select().options).map(o => o.textContent)).toEqual(['None', 'shop-app', 'site'])
    expect(screen.getByTestId('task-workspace-hint').textContent).toBe('If this task changes code, choose the workspace with Git it is for.')
    fireEvent.change(select(), { target: { value: 'w1' } })
    expect(onChange).toHaveBeenCalledWith('w1')
    rerender(<TaskWorkspaceField projectId="p1" value="w1" onChange={onChange} />)
    expect(screen.getByTestId('task-workspace-hint').textContent).toBe('Its runs work on a branch of their own, which you merge into main.')
  })

  it('is not there where the project has no workspace that uses Git', () => {
    answers.value = { current: null, workspaces: [docs] }
    render(<TaskWorkspaceField projectId="p1" value="" onChange={() => {}} />)
    expect(screen.queryByRole('combobox')).toBeNull()
    cleanup()
    answers.value = { current: null, workspaces: [] }
    render(<TaskWorkspaceField projectId="p1" value="" onChange={() => {}} />)
    expect(screen.queryByText('Code workspace')).toBeNull()
  })
})

describe('a task’s own Code workspace', () => {
  it('shows the one it has, with the same words as the form', () => {
    answers.value = { current: 'w1', workspaces: [docs, shop] }
    render(<TaskCodeWorkspaceFact projectId="p1" taskId="t1" onChange={() => {}} />)
    expect(select().value).toBe('w1')
    expect(screen.getByTestId('task-workspace-hint').textContent).toBe(taskWorkspaceHint({ current: 'w1', workspaces: [docs, shop] }, 'w1'))
  })

  it('keeps a workspace without Git that the task has, and offers no other like it', () => {
    answers.value = { current: 'w2', workspaces: [docs, shop, { id: 'w9', name: 'notes', git: false }] }
    render(<TaskCodeWorkspaceFact projectId="p1" taskId="t1" onChange={() => {}} />)
    expect(select().value).toBe('w2')
    expect(Array.from(select().options).map(o => o.textContent)).toEqual(['None', 'docs', 'shop-app'])
    expect(screen.queryByTestId('task-workspace-hint')).toBeNull()
  })

  it('is on None and says what to choose where the project has one that uses Git', () => {
    answers.value = { current: null, workspaces: [docs, shop] }
    render(<TaskCodeWorkspaceFact projectId="p1" taskId="t1" onChange={() => {}} />)
    expect(select().value).toBe('')
    expect(screen.getByTestId('task-workspace-hint').textContent).toContain('choose shop-app')
  })

  it('is not there when the project has none and the task has none', () => {
    answers.value = { current: null, workspaces: [docs] }
    render(<TaskCodeWorkspaceFact projectId="p1" taskId="t1" onChange={() => {}} />)
    expect(screen.queryByText('Code workspace')).toBeNull()
    expect(offersCodeWorkspace(undefined)).toBe(false)
  })
  it("is its name as text where it can't be changed, as in a closed project, and not there when it has none @T5a @SC-2491", () => {
    answers.value = { current: 'w1', workspaces: [docs, shop] }
    render(<TaskCodeWorkspaceFact projectId="p1" taskId="t1" disabled onChange={() => {}} />)
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.getByText('shop-app')).toBeTruthy()
    cleanup()
    answers.value = { current: null, workspaces: [docs, shop] }
    render(<TaskCodeWorkspaceFact projectId="p1" taskId="t1" disabled onChange={() => {}} />)
    expect(screen.queryByText('Code workspace')).toBeNull()
  })
})
