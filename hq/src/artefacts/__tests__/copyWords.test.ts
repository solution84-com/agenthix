import { describe, expect, it } from 'vitest'
import { copiedFolderWords, copyFolderLine } from '../copyWords'

describe('what Copy to… says about the folder it makes @SC-2250', () => {
  it('names the folder before the press, made safe as the copy will make it', () => {
    expect(copyFolderLine('Storefront 2.0 Launch')).toContain('a new folder, “Storefront 2.0 Launch”')
    expect(copyFolderLine('a/b')).toContain('“a-b”')
  })

  it('says where the folder is once done, and the number when the name was taken', () => {
    expect(copiedFolderWords('Storefront', 'Storefront 2.0 Launch', 'files/designs/Storefront 2.0 Launch'))
      .toBe('Copied to Storefront › Files › designs › Storefront 2.0 Launch.')
    expect(copiedFolderWords('Your space', 'Launch', 'files/Launch (2)'))
      .toBe('Copied to Your space › Files › Launch (2). “Launch” was already there, so the folder is “Launch (2)”.')
  })
})
