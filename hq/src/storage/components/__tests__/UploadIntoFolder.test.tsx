// @vitest-environment jsdom
/**
 * Upload in the file manager (attachments spec section 10, *Screens › The task page's Files tab* and *The file
 * manager*): Upload and drop on the folder shown, each file on its own, a taken name said, a failure with Try again
 * and Remove; absent for someone who may only read.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

const state = vi.hoisted(() => ({ upload: vi.fn() }))
vi.mock('../../../shared/files/streamUpload', () => ({ uploadIntoPlace: state.upload }))

import { UploadIntoFolder } from '../UploadIntoFolder'

const task = { ownerType: 'project' as const, ownerId: 'p1', taskId: 't1', folder: 'in' }
const files = { ownerType: 'project' as const, ownerId: 'p1', folder: 'reports' }
const file = (name = 'build.zip', size = 3) => new File([new Uint8Array(size)], name)

function shown(at: typeof task | typeof files, mayWork = true) {
  const onUploaded = vi.fn()
  render(<UploadIntoFolder at={at} mayWork={mayWork} onUploaded={onUploaded}><p>the listing</p></UploadIntoFolder>)
  return onUploaded
}
const pick = (f: File[]) => act(async () => { fireEvent.change(screen.getByLabelText('Files to upload'), { target: { files: f } }) })

beforeEach(() => { state.upload.mockReset() })
afterEach(cleanup)

describe('Upload @SC-2268', () => {
  it("is offered in a task's folder and in any other folder the person may work in", () => {
    shown(task)
    expect(screen.getByRole('button', { name: 'Upload' })).toBeTruthy()
    expect(screen.getByText('the listing')).toBeTruthy()
    cleanup()
    shown(files)
    expect(screen.getByRole('button', { name: 'Upload' })).toBeTruthy()
  })

  it('is absent where the person may only read the folder', () => {
    shown(task, false)
    expect(screen.queryByRole('button', { name: 'Upload' })).toBeNull()
    expect(screen.getByText('the listing')).toBeTruthy()
  })
})

describe('uploading', () => {
  it('writes each file into the folder shown, reads the listing again, and says when a name was taken', async () => {
    state.upload.mockImplementation(async (_at: unknown, f: File) => ({ name: f.name === 'a.txt' ? 'a (2).txt' : f.name, path: f.name }))
    const onUploaded = shown(task)
    await pick([file('a.txt'), file('b.txt')])
    expect(state.upload).toHaveBeenCalledTimes(2)
    expect(state.upload.mock.calls[0]![0]).toEqual(task)
    expect(onUploaded).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Uploaded as a (2).txt: the name was taken.')).toBeTruthy()
    expect(screen.getByText('Uploaded')).toBeTruthy()
  })

  it('shows progress while a file is on its way', async () => {
    let progress: (share: number) => void = () => {}
    state.upload.mockImplementation((_at: unknown, _f: File, onProgress: (share: number) => void) => { progress = onProgress; return new Promise(() => {}) })
    shown(task)
    await pick([file()])
    act(() => progress(0.4))
    expect(screen.getByRole('status').textContent).toBe('Uploading · 40%')
  })

  it('takes files dropped on the folder', async () => {
    state.upload.mockResolvedValue({ name: 'x.png', path: 'x.png' })
    shown(task)
    const drop = screen.getByTestId('upload-drop')
    fireEvent.dragOver(drop, { dataTransfer: { types: ['Files'], files: [] } })
    expect(drop.getAttribute('data-over')).toBe('true')
    await act(async () => { fireEvent.drop(drop, { dataTransfer: { types: ['Files'], files: [file('x.png')] } }) })
    expect(state.upload).toHaveBeenCalledTimes(1)
    expect(drop.getAttribute('data-over')).toBeNull()
  })

  it('says a failure on that file alone, with Try again and Remove, and the others carry on', async () => {
    state.upload
      .mockRejectedValueOnce(new Error("The place's Execution Site couldn't write it. Nothing was uploaded."))
      .mockResolvedValueOnce({ name: 'ok.txt', path: 'ok.txt' })
    const onUploaded = shown(task)
    await pick([file('bad.txt'), file('ok.txt')])
    expect(screen.getByText("Not uploaded: The place's Execution Site couldn't write it. Nothing was uploaded.")).toBeTruthy()
    expect(onUploaded).toHaveBeenCalledTimes(1)

    state.upload.mockResolvedValueOnce({ name: 'bad.txt', path: 'bad.txt' })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })) })
    expect(state.upload).toHaveBeenCalledTimes(3)
    expect(screen.queryByText(/Not uploaded/)).toBeNull()
  })

  it('Remove takes a failed file off the list', async () => {
    state.upload.mockRejectedValueOnce(new Error('The file didn\'t reach HQ. Check the connection and try again.'))
    shown(task)
    await pick([file('bad.txt')])
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(screen.queryByText('bad.txt')).toBeNull()
  })

  it('refuses a file over 10 MB in the browser, sending nothing', async () => {
    shown(task)
    await pick([file('big.bin', 10 * 1024 * 1024 + 1)])
    expect(state.upload).not.toHaveBeenCalled()
    expect(screen.getByText('Not uploaded: big.bin is over 10 MB, the most one upload takes.')).toBeTruthy()
  })
})
