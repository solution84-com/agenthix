// @vitest-environment jsdom
/** Words being written are the writer's until they save or cancel: not a lost role, a release or a deletion takes them (handling-errors; access.md A6). */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

vi.mock('../../../../../ui/node_modules/react/index.js', async () => await import('react'))
vi.mock('../../../../../ui/node_modules/react/jsx-runtime.js', async () => await import('react/jsx-runtime'))
vi.mock('../../../../../ui/node_modules/react/jsx-dev-runtime.js', async () => await import('react/jsx-dev-runtime'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/esm/lucide-react.mjs', async () => await import('lucide-react'))
vi.mock('../../../../../ui/node_modules/lucide-react/dist/cjs/lucide-react.js', async () => await import('lucide-react'))
vi.mock('../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))
const copied = vi.hoisted(() => vi.fn())
vi.mock('@agenthix/ui/primitives', async importOriginal => ({ ...(await importOriginal<object>()), copyText: (t: string) => { copied(t); return Promise.resolve(true) } }))

import { KeptWords, WordsKept } from '../../../shared/keptWords/KeptWords'
import { TaskDescriptionField, TaskTitleField } from '../TaskTextFields'

afterEach(() => { cleanup(); copied.mockReset() })

const refused = () => Object.assign(new Error('x'), { statusCode: 403, data: { message: 'Changing this task needs the Planner, Member or Admin role. Nothing was changed.' } })

describe.each([
  ['title', TaskTitleField, /^Title: Old\. Edit/, 'Title'],
  ['description', TaskDescriptionField, /^Description\. Edit/, 'Description'],
] as const)('a %s being written', (_, Field, edit, box) => {
  const start = (onSave = vi.fn().mockRejectedValue(refused())) => {
    const view = render(<Field value="Old" onSave={onSave} />)
    fireEvent.click(screen.getByRole('button', { name: edit }))
    fireEvent.change(screen.getByRole('textbox', { name: box }), { target: { value: 'What I wrote' } })
    return { onSave, rerender: (value: string, readOnly: boolean) => view.rerender(<Field value={value} onSave={onSave} readOnly={readOnly} />) }
  }
  const words = () => (screen.getByRole('textbox', { name: box, hidden: true }) as HTMLInputElement).value

  it('stays with its words, and says so, when the person may no longer change it', () => {
    start().rerender('Old', true)
    expect(words()).toBe('What I wrote')
    expect(screen.getByRole('status').textContent).toContain('You can’t change this any more')
  })

  it('keeps the refusal and the words when the refused Save is what shows the role is gone', async () => {
    const t = start()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const said = await screen.findByRole('alert')
    t.rerender('Old', true)
    expect(said.textContent).toContain('needs the Planner, Member or Admin role')
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(words()).toBe('What I wrote')
  })

  it('is read only once it is cancelled', () => {
    start().rerender('Theirs', true)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('Theirs')).toBeTruthy()
  })

  it('closes at once where nothing was written', () => {
    const view = render(<Field value="Old" onSave={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: edit }))
    view.rerender(<Field value="Old" onSave={vi.fn()} readOnly />)
    expect(screen.queryByRole('textbox')).toBeNull()
    view.rerender(<Field value="Old" onSave={vi.fn()} />)
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})

describe('a page that goes while someone writes on it', () => {
  function Page({ gone }: { gone: boolean }) {
    return <WordsKept>{gone ? <><p>It is gone</p><KeptWords /></> : <><TaskTitleField value="Old" onSave={vi.fn()} /><TaskDescriptionField value="" onSave={vi.fn()} /></>}</WordsKept>
  }

  it('gives the words back to copy, and nothing where nothing was being written', () => {
    const view = render(<Page gone={false} />)
    fireEvent.click(screen.getByRole('button', { name: /^Description\. Edit/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Description' }), { target: { value: 'Two paragraphs' } })
    view.rerender(<Page gone />)
    const kept = within(screen.getByRole('region', { name: 'What you were writing' }))
    expect(kept.getAllByRole('textbox').map(b => [b.getAttribute('aria-label'), (b as HTMLTextAreaElement).value])).toEqual([['The description', 'Two paragraphs']])
    fireEvent.click(kept.getByRole('button', { name: 'Copy: The description' }))
    expect(copied).toHaveBeenCalledWith('Two paragraphs')
    cleanup()
    render(<Page gone />)
    expect(screen.queryByRole('region')).toBeNull()
  })

  it('has nothing of what was cancelled', () => {
    const view = render(<Page gone={false} />)
    fireEvent.click(screen.getByRole('button', { name: /^Title/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'New' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    view.rerender(<Page gone />)
    expect(screen.queryByRole('region')).toBeNull()
  })
})
