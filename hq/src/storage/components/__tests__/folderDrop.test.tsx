// @vitest-environment jsdom
/**
 * Upload in the file manager beyond the folder shown (attachments spec, *Screens › The file manager*: "dropping on a
 * subfolder uploads there"): a drop on a folder of the tree writes into that folder only, opens it and reads it again;
 * where the person may only read, a drop says why nothing was uploaded; with a file open nothing is taken.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

const uiLucideReactPath = vi.hoisted(() => {
  const uiEntry = require.resolve('@agenthix/ui/projects')
  return require('node:module').createRequire(uiEntry).resolve('lucide-react')
})
vi.mock(uiLucideReactPath, async (importOriginal) => {
  const icon = () => null
  return { ...(await importOriginal<object>()), File: icon, FileImage: icon, FileText: icon, Folder: icon, Search: icon, X: icon }
})
const state = vi.hoisted(() => ({
  upload: vi.fn(),
  refetch: {} as Record<string, ReturnType<typeof vi.fn>>,
  byPath: {} as Record<string, { name: string; isDir?: boolean }[]>,
}))
vi.mock('../../../shared/files/streamUpload', () => ({ uploadIntoPlace: state.upload }))
vi.mock('../../pages/filesToolData', () => ({
  useFolder: (_t: unknown, path: string) => {
    state.refetch[path] ??= vi.fn(async () => ({}))
    return { data: state.byPath[path], isLoading: false, error: null, refetch: state.refetch[path] }
  },
}))

import { DROP_REFUSED, UploadIntoFolder } from '../UploadIntoFolder'
import { FolderTree } from '../../pages/FolderTree'

const at = { ownerType: 'user' as const, ownerId: 'u1', workspaceId: 'w1', folder: '' }
const file = (name = 'notes.txt') => new File([new Uint8Array(3)], name)
const dropOn = (el: Element, files: File[]) => act(async () => {
  fireEvent.dragOver(el, { dataTransfer: { types: ['Files'], files: [] } })
  fireEvent.drop(el, { dataTransfer: { types: ['Files'], files } })
})

function shown(opts: { mayWork?: boolean; offered?: boolean } = {}) {
  const onUploaded = vi.fn()
  render(
    <UploadIntoFolder at={at} mayWork={opts.mayWork ?? true} offered={opts.offered} onUploaded={onUploaded}>
      <FolderTree target={{ ownerType: 'user', ownerId: 'u1', workspaceId: 'w1' }} selected={null} onOpenFile={vi.fn()} />
    </UploadIntoFolder>,
  )
  return onUploaded
}

beforeEach(() => {
  state.upload.mockReset()
  state.refetch = {}
  state.byPath = { '': [{ name: 'reports', isDir: true }, { name: 'README.md' }], reports: [{ name: 'q3.md' }] }
})
afterEach(cleanup)

describe('a drop on a folder of the tree', () => {
  it('uploads into that folder alone, opens it and reads it again', async () => {
    state.upload.mockResolvedValue({ name: 'notes.txt', path: 'reports/notes.txt' })
    const onUploaded = shown()
    const row = screen.getByRole('button', { name: 'reports' })
    expect(row.getAttribute('aria-expanded')).toBe('false')
    await dropOn(row, [file()])
    expect(state.upload).toHaveBeenCalledTimes(1)
    expect(state.upload.mock.calls[0]![0]).toEqual({ ...at, folder: 'reports' })
    expect(onUploaded).not.toHaveBeenCalled()
    expect(row.getAttribute('aria-expanded')).toBe('true')
    expect(state.refetch.reports).toHaveBeenCalled()
    expect(screen.getByText('Uploaded into reports')).toBeTruthy()
  })

  it('marks the folder while files are dragged over it', () => {
    shown()
    const row = screen.getByRole('button', { name: 'reports' })
    fireEvent.dragOver(row, { dataTransfer: { types: ['Files'], files: [] } })
    expect(row.getAttribute('data-drop-over')).toBe('true')
    expect(screen.getByTestId('upload-drop').getAttribute('data-over')).toBeNull()
  })

  it('a file of the tree takes no drop of its own: it goes to the folder shown', async () => {
    state.upload.mockResolvedValue({ name: 'notes.txt', path: 'notes.txt' })
    const onUploaded = shown()
    await dropOn(screen.getByRole('button', { name: 'README.md' }), [file()])
    expect(state.upload.mock.calls[0]![0]).toEqual(at)
    expect(onUploaded).toHaveBeenCalledTimes(1)
  })
})

describe('where nothing may be uploaded', () => {
  it('a drop where the person may only read says why, and uploads nothing', async () => {
    shown({ mayWork: false })
    expect(screen.queryByRole('button', { name: 'Upload' })).toBeNull()
    await dropOn(screen.getByRole('button', { name: 'reports' }), [file()])
    expect(state.upload).not.toHaveBeenCalled()
    expect(screen.getByTestId('attention-text').textContent).toBe(DROP_REFUSED)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await dropOn(screen.getByTestId('upload-drop'), [file()])
    expect(state.upload).not.toHaveBeenCalled()
    expect(screen.getByTestId('attention-text').textContent).toBe(DROP_REFUSED)
  })

  it('with a file open, no Upload and no drop target', () => {
    shown({ offered: false })
    expect(screen.queryByRole('button', { name: 'Upload' })).toBeNull()
    expect(screen.queryByTestId('upload-drop')).toBeNull()
  })
})
