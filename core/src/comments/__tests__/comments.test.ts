import { describe, expect, it } from 'vitest'
import {
  COMMENT_CAPS, commentFileKey, csvRows, describePart, isCommentId, jsonPathSteps, makeCommentId, quotePart,
  readCommentPart, readCommentTarget, readPartTarget,
} from '../index.js'

describe('what a comment is on, in one spelling @SC-2252', () => {
  it('spells two paths to one file the same way, so they share one set of comments', () => {
    const a = readCommentTarget({ loc: { ownerType: 'project', ownerId: 'p1' }, path: './plans//pricing.md' })
    const b = readCommentTarget({ loc: { ownerType: 'project', ownerId: 'p1', workspaceId: null }, path: 'plans/pricing.md/' })
    expect(a && commentFileKey(a)).toBe('place:project:p1:files:plans/pricing.md')
    expect(a && b && commentFileKey(a) === commentFileKey(b)).toBe(true)
  })

  it('refuses a path that steps up or is absolute, and a location with a workspace and a task', () => {
    expect(readCommentTarget({ loc: { ownerType: 'project', ownerId: 'p1' }, path: '../secret' })).toBeNull()
    expect(readCommentTarget({ loc: { ownerType: 'project', ownerId: 'p1' }, path: '/etc/passwd' })).toBeNull()
    expect(readCommentTarget({ loc: { ownerType: 'project', ownerId: 'p1', workspaceId: 'w', taskId: 't' }, path: 'a' })).toBeNull()
    expect(readCommentTarget({ loc: { ownerType: 'org', ownerId: 'p1' }, path: 'a' })).toBeNull()
  })

  it('names an artefact by its id and an attachment by its id, with nothing else', () => {
    const id = makeCommentId(new Date('2026-11-24T09:15:02.114Z'), 'a1b2c3d4')
    expect(id).toBe('20261124T091502114Z-a1b2c3d4')
    expect(isCommentId(id)).toBe(true)
    expect(readCommentTarget({ artefact: id, path: 'index.html', extra: 1 })).toEqual({ artefact: id, path: 'index.html' })
    expect(readCommentTarget({ attachment: id, path: 'x' })).toEqual({ attachment: id })
    expect(readCommentTarget({ artefact: 'nope', path: 'a' })).toBeNull()
  })
})

describe('a part, as a pick reports it', () => {
  it('takes only the fields of its kind', () => {
    expect(readCommentPart({ kind: 'lines', lines: [41, 42], text: 'if (coupon)', says: 'injected', fromPage: true }))
      .toEqual({ kind: 'lines', lines: [41, 42], text: 'if (coupon)' })
  })

  it('cuts a quote over the cap and marks it cut', () => {
    const part = readCommentPart({ kind: 'block', lines: [1, 1], text: 'x'.repeat(COMMENT_CAPS.quote + 5) })
    expect(part).toMatchObject({ cut: true })
    expect((part as { text: string }).text).toHaveLength(COMMENT_CAPS.quote)
  })

  it('refuses a range backwards, an area outside the image, and an unknown kind', () => {
    expect(readCommentPart({ kind: 'lines', lines: [5, 4], text: '' })).toBeNull()
    expect(readCommentPart({ kind: 'area', area: [0.8, 0.1, 0.3, 0.1] })).toBeNull()
    expect(readCommentPart({ kind: 'script', text: 'x' })).toBeNull()
  })

  it('ignores any text an agent gives with a target', () => {
    expect(readPartTarget({ kind: 'lines', lines: [2, 3], text: 'made up' })).toEqual({ kind: 'lines', lines: [2, 3] })
    expect(describePart({ kind: 'cell', row: 40, column: 'price' })).toBe('the cell price of row 40')
  })
})

describe("a moved part's quote is read from the file", () => {
  const md = '# Plan\n\nStandard delivery · 2 to 3 days\nNext day delivery · the default\n'

  it('reads the lines from the file, never from the agent', () => {
    expect(quotePart({ kind: 'block', lines: [4, 4] }, md)).toEqual({ ok: true, part: { kind: 'block', lines: [4, 4], text: 'Next day delivery · the default' } })
    expect(quotePart({ kind: 'lines', lines: [4, 5] }, md)).toEqual({ ok: false, refusal: 'not-a-part' })
  })

  it('reads a JSON value by its path', () => {
    const json = JSON.stringify({ orders: [{}, {}, {}, { total: 12.5 }], 'a key': 'v' })
    expect(jsonPathSteps('orders[3].total')).toEqual(['orders', 3, 'total'])
    expect(quotePart({ kind: 'path', path: 'orders[3].total' }, json)).toEqual({ ok: true, part: { kind: 'path', path: 'orders[3].total', value: '12.5' } })
    expect(quotePart({ kind: 'path', path: '["a key"]' }, json)).toMatchObject({ ok: true, part: { value: 'v' } })
    expect(quotePart({ kind: 'path', path: 'orders[9]' }, json)).toEqual({ ok: false, refusal: 'not-a-part' })
    expect(quotePart({ kind: 'path', path: 'constructor' }, json)).toEqual({ ok: false, refusal: 'not-a-part' })
  })

  it('reads a cell by its header and row', () => {
    const csv = 'name,price\nStarter,"1,000"\nTeam,20\n'
    expect(csvRows(csv)).toEqual([['name', 'price'], ['Starter', '1,000'], ['Team', '20']])
    expect(quotePart({ kind: 'cell', row: 1, column: 'price' }, csv)).toMatchObject({ ok: true, part: { text: '1,000' } })
    expect(quotePart({ kind: 'cell', row: 3, column: 'price' }, csv)).toEqual({ ok: false, refusal: 'not-a-part' })
    expect(quotePart({ kind: 'cell', column: 'cost' }, csv)).toEqual({ ok: false, refusal: 'not-a-part' })
  })

  it('finds a box by its name in the diagram source', () => {
    const mmd = 'flowchart LR\n  Cart --> Coupon\n  %% Ghost\n'
    expect(quotePart({ kind: 'node', node: 'Coupon' }, mmd)).toEqual({ ok: true, part: { kind: 'node', node: 'Coupon' } })
    expect(quotePart({ kind: 'node', node: 'Ghost' }, mmd)).toEqual({ ok: false, refusal: 'not-a-part' })
    expect(quotePart({ kind: 'node', node: 'Coup' }, mmd)).toEqual({ ok: false, refusal: 'not-a-part' })
  })

  it("never moves a PDF's text; reads a page's element from its source", () => {
    expect(quotePart({ kind: 'text', page: 2 }, '')).toEqual({ ok: false, refusal: 'pdf-text' })
    expect(quotePart({ kind: 'element', element: '#buy' }, '<button id="buy">Buy</button>')).toEqual({ ok: true, part: { kind: 'element', element: '#buy', text: 'Buy', line: 1 } })
  })
})
