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
vi.mock('wasp/client/operations', () => ({ useQuery: vi.fn(), getTaskActivity: {} }))
vi.mock('../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))
const copied = vi.hoisted(() => vi.fn())
vi.mock('@agenthix/ui/primitives', async importOriginal => ({ ...(await importOriginal<object>()), copyText: (t: string) => { copied(t); return Promise.resolve(true) } }))

import { KeptWords, WordsKept } from '../../../shared/keptWords/KeptWords'
import { TaskDescriptionField, TaskTitleField } from '../TaskTextFields'
import { lastDescriptionEdit, writtenBy } from '../useDescriptionEdit'

afterEach(() => { cleanup(); copied.mockReset() })

const refused = () => Object.assign(new Error('x'), { statusCode: 403, data: { message: 'Changing this task needs the Planner, Member or Admin role. Nothing was changed.' } })

describe.each([
  ['title', TaskTitleField, /^Edit the title$/, 'Title'],
  ['description', TaskDescriptionField, /^Edit the description$/, 'Description'],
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
    fireEvent.click(screen.getByRole('button', { name: 'Edit the description' }))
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
    fireEvent.click(screen.getByRole('button', { name: 'Edit the title' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'New' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    view.rerender(<Page gone />)
    expect(screen.queryByRole('region')).toBeNull()
  })
})

describe('the description, a card @SC-2522', () => {
  const at = new Date(2026, 10, 6, 7, 54)

  it('says when it was last changed and by whom in its header strip, with Edit at its right', () => {
    render(<TaskDescriptionField value="## Outcome" onSave={vi.fn()} edited={{ at, by: 'Ada' }} />)
    const head = screen.getByText('Description').parentElement!.parentElement!
    expect(head.textContent).toMatch(/^Description · edited 6 Nov(, 2026)?, 07:54 by AdaEdit$/)
    expect(within(head).getByRole('button', { name: 'Edit the description' }).textContent).toBe('Edit')
    expect(head.contains(screen.getByText('## Outcome'))).toBe(false)
  })

  it('says "Description" alone where its last change isn\'t known, and "you" for the reader', () => {
    const view = render(<TaskDescriptionField value="Words" onSave={vi.fn()} />)
    expect(screen.getByText('Description').parentElement!.textContent).toBe('Description')
    view.rerender(<TaskDescriptionField value="Words" onSave={vi.fn()} edited={{ at, by: 'You' }} />)
    expect(screen.getByText('Description').parentElement!.textContent).toContain('by you')
  })

  it('keeps "Add a description…" in the card when empty, and shows nothing to who may not change it', () => {
    const view = render(<TaskDescriptionField value="" onSave={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add a description…' }))
    expect(screen.getByRole('textbox', { name: 'Description' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    view.rerender(<TaskDescriptionField value="" onSave={vi.fn()} readOnly />)
    expect(view.container.textContent).toBe('')
  })

  it('becomes the editor: its strip says "editing" with Cancel and Save, the box half the window, ⌘↵ saves @SC-2523', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined)
    render(<TaskDescriptionField value="Words" onSave={onSave} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit the description' }))
    const box = screen.getByRole('textbox', { name: 'Description' })
    expect(box.className).toContain('text-body')
    const strip = screen.getByText('Description').parentElement!.parentElement!
    expect(strip.textContent).toBe('Description · editingCancelSave')
    expect((box.parentElement as HTMLElement).style.height).toBe('50vh')
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Expand' })).toBeTruthy()
    fireEvent.change(box, { target: { value: 'New words' } })
    fireEvent.keyDown(box, { key: 'Enter', metaKey: true })
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith('New words'))
  })

  it('says "written" by its maker where no edit is known, and nothing of it while it is empty', () => {
    const view = render(<TaskDescriptionField value="Words" onSave={vi.fn()} edited={{ at, by: 'Ada', how: 'written' }} />)
    expect(screen.getByText('Description').parentElement!.textContent).toMatch(/^Description · written 6 Nov(, 2026)?, 07:54 by Ada$/)
    view.rerender(<TaskDescriptionField value="" onSave={vi.fn()} edited={{ at, by: 'Ada', how: 'written' }} />)
    expect(screen.getByText('Description').parentElement!.textContent).toBe('Description')
  })
})

describe('its last change, from the Activity @SC-2522', () => {
  const row = (kind: string, fields: string[] | undefined, name: string | null, createdAt: string) => ({ kind, name, createdAt, detail: fields ? { fields } : {} })

  it('is the newest edit that names the description, with who made it', () => {
    expect(lastDescriptionEdit([
      row('EDITED', ['title'], 'Ada', '2026-12-03'),
      row('COMMENTED', undefined, 'Ada', '2026-12-02'),
      row('EDITED', ['title', 'description'], 'Juniper', '2026-12-01'),
      row('EDITED', ['description'], 'Ada', '2026-11-01'),
    ])).toEqual({ at: '2026-12-01', by: 'Juniper', how: 'edited' })
  })

  it('is unknown where none of the rows read is one, or nothing is read yet', () => {
    expect(lastDescriptionEdit([row('CREATED', undefined, 'Ada', '2026-12-01')])).toBeNull()
    expect(lastDescriptionEdit(undefined)).toBeNull()
  })

  it("says you only of what the reader wrote themself, not of what a connection of theirs wrote", () => {
    expect(writtenBy('2026-12-01', { name: 'Ada', userId: 'u1' }, 'u1')?.by).toBe('You')
    expect(writtenBy('2026-12-01', { name: 'Claude Code, for Ada', userId: 'u1', viaConnection: 'Claude Code' }, 'u1')?.by).toBe('Claude Code, for Ada')
  })
})

describe('words to read and copy, not to press', () => {
  it('a description\'s words are no button: only Edit, in the strip, opens the editor', () => {
    render(<TaskDescriptionField value="Select any part of me" onSave={vi.fn()} />)
    const words = screen.getByText('Select any part of me')
    expect(words.closest('button, [role="button"]')).toBeNull()
    fireEvent.click(words)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getAllByRole('button').map(b => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Edit the description'])
  })

  it('the title is words to read, with Edit beside them; Edit writes it in a box at its size that wraps, Enter saves @SC-2521', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined)
    render(<TaskTitleField value="Old" onSave={onSave} />)
    const words = screen.getByRole('heading', { name: 'Old' })
    expect(words.closest('button')).toBeNull()
    fireEvent.click(words)
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Edit the title' }))
    const box = screen.getByRole('textbox', { name: 'Title' }) as HTMLTextAreaElement
    expect(box.tagName).toBe('TEXTAREA')
    expect(box.className).toContain('text-h2')
    expect(box.className).toContain('border-field-focus')
    fireEvent.change(box, { target: { value: 'Two\nlines' } })
    expect(box.value).toBe('Two lines')
    fireEvent.keyDown(box, { key: 'Enter' })
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledWith('Two lines'))
  })

})
