import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MarkdownBox } from '../MarkdownBox'

afterEach(cleanup)

const CARD = { head: <button type="button">Save</button>, height: { key: 'test', initial: '50vh' } }

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial)
  return <MarkdownBox value={value} onChange={setValue} renderPreview={t => <p>preview:{t}</p>} label="Description" />
}

describe('MarkdownBox, the one Markdown editor', () => {
  it('writes in a textarea with the formatting toolbar', () => {
    render(<Harness />)
    expect(screen.getByRole('textbox', { name: 'Description' })).toBeTruthy()
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /Bold|Italic|Checklist|Link/ })).toHaveLength(4)
  })

  it('a toolbar button writes its Markdown into the text', () => {
    render(<Harness initial="hello" />)
    fireEvent.click(screen.getByRole('button', { name: 'Bulleted list' }))
    expect((screen.getByRole('textbox', { name: 'Description' }) as HTMLTextAreaElement).value).toContain('- ')
  })

  it('Preview shows the text as the app renders it, and says so when empty', () => {
    const { unmount } = render(<Harness initial="x" />)
    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }))
    expect(screen.getByTestId('markdown-preview').textContent).toBe('preview:x')
    unmount()
    render(<Harness />)
    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }))
    expect(screen.getByText('Nothing to preview yet.')).toBeTruthy()
  })

  it('opened on Preview, shows the text as it reads, and a click into it opens Write', () => {
    render(<MarkdownBox value="**Check** the links" onChange={() => {}} renderPreview={t => <p>preview:{t}</p>} label="Instructions" defaultTab="preview" />)
    expect(screen.getByRole('tab', { name: 'Preview' }).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(screen.getByText('preview:**Check** the links'))
    expect(screen.getByRole('textbox', { name: 'Instructions' })).toBeTruthy()
  })

  it('compact is two lines with no Write, Preview or toolbar, and the same box once turned off', () => {
    const { rerender } = render(<MarkdownBox value="" onChange={() => {}} renderPreview={t => <p>{t}</p>} label="Reply" compact />)
    const box = screen.getByRole('textbox', { name: 'Reply' }) as HTMLTextAreaElement
    expect(box.rows).toBe(2)
    expect(screen.queryByRole('tab', { name: 'Preview' })).toBeNull()
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    rerender(<MarkdownBox value="" onChange={() => {}} renderPreview={t => <p>{t}</p>} label="Reply" />)
    expect(screen.getByRole('textbox', { name: 'Reply' })).toBe(box)
    expect(screen.getByRole('tab', { name: 'Preview' })).toBeTruthy()
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeTruthy()
  })

  it('a box without compact is as it was: three lines, Write and Preview, the toolbar', () => {
    render(<Harness />)
    expect((screen.getByRole('textbox', { name: 'Description' }) as HTMLTextAreaElement).rows).toBe(3)
  })

  it('as a card @SC-2523: the caller\'s bar on top, the text at the shown size in a box of a set height that scrolls', () => {
    render(<MarkdownBox card={CARD} value={'x\n'.repeat(80)} onChange={() => {}} renderPreview={t => <p>{t}</p>} label="Description" footer={<span>Markdown</span>} />)
    const box = screen.getByRole('textbox', { name: 'Description' })
    expect(box.className).toContain('text-body')
    expect(box.className).toContain('overflow-y-auto')
    expect((box.parentElement as HTMLElement).style.height).toBe('50vh')
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy()
    expect(screen.getByRole('separator', { name: 'Drag to resize the box' })).toBeTruthy()
  })

  it('⌘↵ or Ctrl↵ from anywhere in it submits @SC-2523', () => {
    const onSubmit = vi.fn()
    render(<MarkdownBox card={CARD} value="x" onChange={() => {}} onSubmit={onSubmit} renderPreview={t => <p>{t}</p>} label="Description" />)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Bold' }), { key: 'Enter', metaKey: true })
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Description' }), { key: 'Enter', ctrlKey: true })
    expect(onSubmit).toHaveBeenCalledTimes(2)
  })

  it('the grip sets its height, remembered on this device under its own name @SC-2523', () => {
    localStorage.clear()
    const { unmount } = render(<MarkdownBox card={CARD} value="x" onChange={() => {}} renderPreview={t => <p>{t}</p>} label="Description" />)
    const grip = screen.getByRole('separator', { name: 'Drag to resize the box' })
    const sized = screen.getByRole('textbox', { name: 'Description' }).parentElement as HTMLElement
    sized.getBoundingClientRect = () => ({ height: 300 }) as DOMRect
    fireEvent.keyDown(grip, { key: 'ArrowDown' })
    expect(sized.style.height).toBe('324px')
    unmount()
    render(<MarkdownBox card={CARD} value="x" onChange={() => {}} renderPreview={t => <p>{t}</p>} label="Description" />)
    expect((screen.getByRole('textbox', { name: 'Description' }).parentElement as HTMLElement).style.height).toBe('324px')
    localStorage.clear()
  })

  it('⤢ spreads it over the content area with its reminder; Esc puts it back without cancelling @SC-2523', () => {
    const onChange = vi.fn()
    render(<MarkdownBox card={{ ...CARD, reminder: 'The books · FIN-8' }} value="kept" onChange={onChange} renderPreview={t => <p>{t}</p>} label="Description" />)
    fireEvent.click(screen.getByRole('button', { name: 'Expand' }))
    const root = screen.getByTestId('markdown-card-box')
    expect(root.className).toContain('fixed')
    expect(screen.getByText('The books · FIN-8')).toBeTruthy()
    expect(screen.queryByRole('separator')).toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(root.className).not.toContain('fixed')
    expect((screen.getByRole('textbox', { name: 'Description' }) as HTMLTextAreaElement).value).toBe('kept')
    expect(onChange).not.toHaveBeenCalled()
  })
})
