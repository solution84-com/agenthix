import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { TaskStatusPill } from '../TaskStatusPill'

afterEach(cleanup)

const [css] = Object.values(import.meta.glob('../../theme/tokens.css', { query: '?raw', import: 'default', eager: true })) as string[]
const DARK = css.slice(css.indexOf('@theme {'), css.indexOf(':root[data-theme="light"],'))
const LIGHT = css.slice(css.indexOf(':root[data-theme="light"],'), css.indexOf(':root[data-theme="dark"]'))
const valueOf = (block: string, token: string) => new RegExp(`--color-${token}: #([0-9a-f]{6});`).exec(block)![1]

function luminance(hex: string) {
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}

describe('a status’s pill @SC-2602', () => {
  it('takes its colour from the task state, never from the status’s name, which it always says', () => {
    const look = (name: string, state: 'BACKLOG' | 'TODO' | 'IN_PROGRESS' | 'DONE') => { cleanup(); render(<TaskStatusPill name={name} state={state} />); return screen.getByText(name).className }
    expect(look('Done', 'BACKLOG')).toContain('bg-chip text-text-secondary')
    expect(look('Ready', 'TODO')).toContain('bg-chip text-text-secondary')
    expect(look('In review', 'IN_PROGRESS')).toContain('bg-status-progress-subtle text-status-progress')
    expect(look('Shipped', 'DONE')).toContain('bg-status-done-subtle text-status-done')
  })

  it.each([['dark', DARK], ['light', LIGHT]])('reads at 4.5:1 or more on its fill, %s', (_theme, block) => {
    for (const status of ['status-progress', 'status-done']) expect(contrast(valueOf(block, status), valueOf(block, `${status}-subtle`)), status).toBeGreaterThanOrEqual(4.5)
  })
})
