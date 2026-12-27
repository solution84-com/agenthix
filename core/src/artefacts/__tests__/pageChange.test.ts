/** What an open page is handed when it was published again (pageChange.ts). The scripts run in relay's browser tests. */
import { describe, expect, it } from 'vitest'
import { ARTEFACT_PAGE_CHANGE_MESSAGE, changedDataFiles, PAGE_CHANGE_MAX, pageChangeMessage } from '../pageChange.js'

const page = (hashes: Record<string, string>, entry = 'index.html') => ({ entry, hashes: { 'index.html': 'i', 'app.js': 'j', 'data.json': 'd', 'chart.png': 'c', ...hashes } })

describe('which files an open page is handed @SC-2669', () => {
  it('is the data files that changed', () => {
    expect(changedDataFiles(page({}), page({ 'data.json': 'd2', 'chart.png': 'c2' }))).toEqual(['data.json', 'chart.png'])
  })
  it('is none, so the page loads again, when anything else changed, or nothing did', () => {
    expect(changedDataFiles(page({}), page({}))).toBeNull()
    expect(changedDataFiles(page({}), page({ 'index.html': 'i2', 'data.json': 'd2' }))).toBeNull()
    expect(changedDataFiles(page({}), page({ 'app.js': 'j2' }))).toBeNull()
    expect(changedDataFiles(page({ 'other.HTML': 'o' }), page({ 'other.HTML': 'o2' }))).toBeNull()
    expect(changedDataFiles(page({}), page({ 'new.json': 'n' }))).toBeNull()
    expect(changedDataFiles(page({ 'old.json': 'o' }), page({ 'new.json': 'o' }))).toBeNull()
    expect(changedDataFiles(page({ 'b.html': 'b' }), page({ 'b.html': 'b', 'data.json': 'd2' }, 'b.html'))).toBeNull()
    expect(changedDataFiles(page({ 'constructor.json': 'x' }), page({ 'toString': 'x' }))).toBeNull()
  })
  it('names a ticket by its path alone', () => {
    expect(pageChangeMessage('/t/a.b.c', ['data.json'])).toEqual({ type: ARTEFACT_PAGE_CHANGE_MESSAGE, at: '/t/a.b.c', paths: ['data.json'] })
    for (const at of ['https://x.example/t/a.b.c', '/t/a.b.c/index.html', '/t/../x', '/s/a.b.c']) expect(pageChangeMessage(at, ['data.json'])).toBeNull()
    expect(pageChangeMessage('/t/a.b.c', [])).toBeNull()
    expect(pageChangeMessage('/t/a.b.c', Array.from({ length: PAGE_CHANGE_MAX + 1 }, (_, i) => `${i}.json`))).toBeNull()
  })
})
