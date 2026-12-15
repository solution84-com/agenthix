import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { TaskTypePill } from '../TaskTypePill'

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

describe('a type’s pill @SC-2461', () => {
  it('is purple for an Epic, blue for an Initiative and neutral for any other', () => {
    const look = (kind?: string) => { cleanup(); render(<TaskTypePill name="Anything" kind={kind} />); return screen.getByTestId('type-pill').className }
    expect(look('EPIC')).toContain('bg-type-epic-subtle text-type-epic')
    expect(look('INITIATIVE')).toContain('bg-type-initiative-subtle text-type-initiative')
    for (const kind of ['TASK', 'CUSTOM', undefined]) expect(look(kind)).toContain('bg-chip text-text-secondary')
  })

  it('takes its colour from the built-in type, never from a name someone typed', () => {
    render(<TaskTypePill name="Epic" kind="CUSTOM" />)
    expect(screen.getByText('Epic').className).toContain('bg-chip')
  })

  it.each([['dark', DARK], ['light', LIGHT]])('reads at 4.5:1 or more on its fill, %s', (_theme, block) => {
    for (const type of ['type-epic', 'type-initiative']) expect(contrast(valueOf(block, type), valueOf(block, `${type}-subtle`)), type).toBeGreaterThanOrEqual(4.5)
  })
})
