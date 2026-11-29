/**
 * The copy-in rule's checks on paths and caps (storage spec section 10, security rule 5): what is sent in, and
 * what the site's walk read, is refused whole at the first entry that breaks a rule, naming that entry and why.
 */
import { describe, it, expect } from 'vitest'
import {
  COPY_IN_MAX_DEPTH, COPY_IN_MAX_FILE_BYTES, COPY_IN_MAX_FILES, COPY_IN_MAX_PATH_CHARS, COPY_IN_MAX_TOTAL_BYTES,
  copyInListRefusal, copyInPathProblem,
} from '../copyIn.js'

describe('copyInPathProblem @SC-2272', () => {
  it('takes a relative, normalised path of plain names', () => {
    for (const p of ['index.html', 'images/logo.png', 'a b/c-d_e.f', 'école/naïve.md']) expect(copyInPathProblem(p)).toBeNull()
  })

  it.each([
    ['empty', ''],
    ['absolute', '/etc/passwd'],
    ['absolute, Windows form', '\\Windows\\x'],
    ['a drive letter', 'C:/x'],
    ['a step out', '../x'],
    ['a step out in the middle', 'a/../../x'],
    ['a dot part', 'a/./b'],
    ['a doubled slash', 'a//b'],
    ['a trailing slash', 'a/'],
    ['a NUL', 'a\0b'],
    ['a control character', 'a\nb'],
    ['a backslash', 'a\\b'],
    ['a name not in NFC', 'e\u0301.md'],
    ['a part too long', `${'x'.repeat(256)}.md`],
    ['too long', 'x'.repeat(COPY_IN_MAX_PATH_CHARS + 1)],
    ['too deep', Array.from({ length: COPY_IN_MAX_DEPTH + 1 }, () => 'd').join('/')],
  ])('refuses a path that is %s', (_what, p) => {
    expect(copyInPathProblem(p)).not.toBeNull()
  })

  it('refuses what is not a string', () => {
    expect(copyInPathProblem(undefined)).not.toBeNull()
    expect(copyInPathProblem(7)).not.toBeNull()
  })
})

describe('copyInListRefusal', () => {
  it('passes a list within every cap', () => {
    expect(copyInListRefusal([{ path: 'index.html', size: 10 }, { path: 'images/a.png', size: 20 }])).toBeNull()
  })

  it('refuses the first bad path, naming it', () => {
    expect(copyInListRefusal([{ path: 'ok.md', size: 1 }, { path: '../escape', size: 1 }]))
      .toMatchObject({ entry: '../escape', reason: 'bad_path' })
  })

  it('refuses an oversized file and an oversized whole', () => {
    expect(copyInListRefusal([{ path: 'big.bin', size: COPY_IN_MAX_FILE_BYTES + 1 }])).toMatchObject({ entry: 'big.bin', reason: 'too_large' })
    const many = Array.from({ length: Math.ceil(COPY_IN_MAX_TOTAL_BYTES / COPY_IN_MAX_FILE_BYTES) + 1 }, (_, i) => ({ path: `f${i}`, size: COPY_IN_MAX_FILE_BYTES }))
    expect(copyInListRefusal(many)).toMatchObject({ reason: 'too_large' })
  })

  it('refuses too many files', () => {
    const list = Array.from({ length: COPY_IN_MAX_FILES + 1 }, (_, i) => ({ path: `f${i}`, size: 0 }))
    expect(copyInListRefusal(list)).toMatchObject({ reason: 'too_many' })
  })

  it('refuses a path twice, and one that is both a file and a folder', () => {
    expect(copyInListRefusal([{ path: 'a', size: 1 }, { path: 'a', size: 1 }])).toMatchObject({ entry: 'a', reason: 'twice' })
    expect(copyInListRefusal([{ path: 'a', size: 1 }, { path: 'a/b', size: 1 }])).toMatchObject({ entry: 'a/b', reason: 'twice' })
    expect(copyInListRefusal([{ path: 'a/b', size: 1 }, { path: 'a', size: 1 }])).toMatchObject({ entry: 'a', reason: 'twice' })
  })

  it('refuses a size that is not a number of bytes', () => {
    expect(copyInListRefusal([{ path: 'a', size: -1 }])).toMatchObject({ reason: 'bad_path' })
    expect(copyInListRefusal([{ path: 'a', size: Number.NaN }])).toMatchObject({ reason: 'bad_path' })
  })
})
