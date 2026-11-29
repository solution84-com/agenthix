import { describe, expect, it } from 'vitest'
import { isCopyInName } from '../../storage/copyIn.js'
import { artefactCopyFolderName, numberedFolderName } from '../copyFolder.js'

describe("the folder an artefact's copy goes in @SC-2250", () => {
  it('is named after the title, as written', () => {
    expect(artefactCopyFolderName('Storefront 2.0 Launch')).toBe('Storefront 2.0 Launch')
  })

  it('is made safe: no slash, control character or leading dot, never empty, within a part\'s length', () => {
    expect(artefactCopyFolderName('a/b\\c')).toBe('a-b-c')
    expect(artefactCopyFolderName('Plan\u0000\n2')).toBe('Plan 2')
    expect(artefactCopyFolderName('..')).toBe('Artefact')
    expect(artefactCopyFolderName('.hidden. ')).toBe('hidden')
    expect(artefactCopyFolderName('   ')).toBe('Artefact')
    expect(artefactCopyFolderName('///')).toBe('---')
    const long = artefactCopyFolderName('é'.repeat(200))
    expect(long.length).toBeLessThanOrEqual(80)
    for (const title of ['a/b', '..', '', '😀'.repeat(300), 'é'.repeat(5), '../etc']) expect(isCopyInName(artefactCopyFolderName(title))).toBe(true)
  })

  it('takes a number after the whole name, a dot in it being no extension', () => {
    expect(numberedFolderName('Storefront 2.0 Launch', 1)).toBe('Storefront 2.0 Launch')
    expect(numberedFolderName('Storefront 2.0 Launch', 2)).toBe('Storefront 2.0 Launch (2)')
  })
})
