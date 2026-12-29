import { describe, expect, it } from 'vitest'
import { parseServed, servedForWriting, servedList } from '../files.js'

const to = '10.42.1.0'

describe('what the first machine serves to the others', () => {
  it('is what the Site wrote', () => {
    const folders = ['projects/p1/container', 'projects/p1/code', 'users/u1/container', 'homes/users/u1/project-p1', 'run-staging/projects/p1', 'run-scratch/projects/p1'].map(folder => ({ folder, to }))
    expect(parseServed(servedList(folders))).toEqual(folders)
  })

  it.each([
    'projects/p1/knowledge', 'projects/p1', 'projects/../container', 'projects/p1/container/files', '/projects/p1/container', 'run', '', 'homes', 'homes/projects/..', 'exchange/c1', 'projects/p1/container\n/etc',
  ])('is never %j', folder => {
    expect(parseServed(servedList([{ folder: 'projects/p1/container', to }, { folder, to }]))).toBeNull()
  })

  it.each(['*', '10.42.1.0/16', '10.42.1.0(rw)', ''])('goes to one address, never %j', address => {
    expect(parseServed(servedList([{ folder: 'projects/p1/container', to: address }]))).toBeNull()
  })

  it("lets another machine write what a container may, and nothing it only reads", () => {
    expect(servedForWriting('projects/p1/container')).toBe(true)
    expect(servedForWriting('projects/p1/code')).toBe(false)
    expect(servedForWriting('run-staging/projects/p1')).toBe(false)
    expect(servedForWriting('homes/projects/p1')).toBe(true)
  })

  it('is nothing for a list it does not know', () => {
    for (const text of ['', '{}', '{"format":2,"folders":[]}', '{"format":1,"folders":{}}']) expect(parseServed(text)).toBeNull()
  })
})
