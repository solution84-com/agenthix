/** A board's pin and its open in Recent name it by the id HQ lists it by (navigation, places.md L12, L13). */
import { describe, expect, it } from 'vitest'
import { boardItemId } from '../boardPin'

describe('the id a board is pinned and recorded by', () => {
  it('is a saved board’s own id', () => {
    expect(boardItemId('p1', 'b9', { saved: { id: 'b9' } })).toBe('b9')
  })

  it('is the project and the key for a built-in board', () => {
    expect(boardItemId('p1', 'state', { saved: null })).toBe('p1:state')
    expect(boardItemId('p1', 'execution', { saved: null })).toBe('p1:execution')
  })

  it('is none for a new view, or before the board is read', () => {
    expect(boardItemId('p1', 'new', { saved: null })).toBeNull()
    expect(boardItemId('p1', 'b9', null)).toBeNull()
    expect(boardItemId('p1', 'b9', undefined)).toBeNull()
  })
})
