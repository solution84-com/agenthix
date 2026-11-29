/**
 * Upload in the file manager (attachments spec section 10; security rule 9): into a task's folder, a place's Files or
 * a workspace, work access to that folder checked by hq before anything is written, the name one plain segment,
 * any type up to 10 MB.
 */
import { describe, it, expect, vi } from 'vitest'
import { HttpError } from 'wasp/server'
import { PLACE_UPLOAD_MAX_BYTES } from '@agenthix/core'
import { uploadIntoPlaceWith, type PlaceUploadDeps, type PlaceUploadInput } from '../placeUploadRoute'

function deps(over: Partial<PlaceUploadDeps> = {}) {
  const writes: unknown[][] = []
  const d: PlaceUploadDeps = {
    mayWork: vi.fn(async () => {}),
    write: vi.fn(async (loc, folder, name) => { writes.push([loc, folder, name]); return { name, path: folder ? `${folder}/${name}` : name } }),
    ...over,
  }
  return { d, writes }
}

const input = (over: Partial<PlaceUploadInput> = {}): PlaceUploadInput => ({
  ownerType: 'project', ownerId: 'p1', taskId: 't1', folder: 'in', name: 'build.zip', bytes: Buffer.from([0, 1, 2]), ...over,
})

describe('Upload into a folder of a place', () => {
  it("writes any type of file into the task's folder the person looks at", async () => {
    const { d, writes } = deps()
    expect(await uploadIntoPlaceWith(input(), 'u1', d)).toEqual({ name: 'build.zip', path: 'in/build.zip' })
    expect(d.mayWork).toHaveBeenCalledWith({ ownerType: 'project', ownerId: 'p1', workspaceId: null, taskId: 't1' }, 'u1')
    expect(writes).toEqual([[{ ownerType: 'project', ownerId: 'p1', workspaceId: null, taskId: 't1' }, 'in', 'build.zip']])
  })

  it("writes into a place's Files and a workspace too, checking work access to each first", async () => {
    const { d, writes } = deps()
    await uploadIntoPlaceWith(input({ taskId: undefined }), 'u1', d)
    await uploadIntoPlaceWith(input({ taskId: undefined, workspaceId: 'w1' }), 'u1', d)
    expect(d.mayWork).toHaveBeenNthCalledWith(1, { ownerType: 'project', ownerId: 'p1', workspaceId: null, taskId: null }, 'u1')
    expect(d.mayWork).toHaveBeenNthCalledWith(2, { ownerType: 'project', ownerId: 'p1', workspaceId: 'w1', taskId: null }, 'u1')
    expect(writes).toHaveLength(2)
    const viewer = deps({ mayWork: async () => { throw new HttpError(403, 'a Viewer only reads') } })
    await expect(uploadIntoPlaceWith(input({ taskId: undefined, workspaceId: 'w1' }), 'u1', viewer.d)).rejects.toMatchObject({ statusCode: 403 })
    expect(viewer.writes).toEqual([])
  })

  it('refuses someone who may only read the folder, writing nothing', async () => {
    const { d, writes } = deps({ mayWork: async () => { throw new HttpError(403, 'a Viewer only reads') } })
    await expect(uploadIntoPlaceWith(input(), 'u1', d)).rejects.toMatchObject({ statusCode: 403 })
    expect(writes).toEqual([])
  })

  it.each(['../x', 'a/b', '', '..', 'a\u0000b'])('refuses the name %j', async name => {
    const { d, writes } = deps()
    await expect(uploadIntoPlaceWith(input({ name }), 'u1', d)).rejects.toMatchObject({ statusCode: 400 })
    expect(writes).toEqual([])
  })

  it.each(['/etc', '../up', 'a//b'])('refuses the folder %j', async folder => {
    const { d, writes } = deps()
    await expect(uploadIntoPlaceWith(input({ folder }), 'u1', d)).rejects.toMatchObject({ statusCode: 400 })
    expect(writes).toEqual([])
  })

  it('refuses a file over 10 MB and a folder that is in a task and a workspace', async () => {
    const { d, writes } = deps()
    await expect(uploadIntoPlaceWith(input({ bytes: Buffer.alloc(PLACE_UPLOAD_MAX_BYTES + 1) }), 'u1', d)).rejects.toMatchObject({ statusCode: 413 })
    await expect(uploadIntoPlaceWith(input({ workspaceId: 'w1' }), 'u1', d)).rejects.toMatchObject({ statusCode: 400 })
    expect(writes).toEqual([])
  })
})
