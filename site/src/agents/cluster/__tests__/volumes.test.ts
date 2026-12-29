import { expect, it } from 'vitest'
import { folderMounts, folderVolumes } from '../volumes'

it('makes a volume of a folder, which only its own namespace may claim', () => {
  const [volume, claim] = folderVolumes({ namespace: 'runs', folders: [{ name: 'place', path: '/srv/projects/p1/container' }] })
  expect(volume).toMatchObject({
    metadata: { name: 'runs-place' },
    spec: { local: { path: '/srv/projects/p1/container' }, claimRef: { namespace: 'runs', name: 'folder-place' }, persistentVolumeReclaimPolicy: 'Retain' },
  })
  expect(claim).toMatchObject({ metadata: { namespace: 'runs', name: 'folder-place' }, spec: { volumeName: 'runs-place' } })
})

it('names each folder once, and mounts one inside another after it', () => {
  const { volumes, volumeMounts } = folderMounts([
    { folder: 'code', subPath: 'w1', mountPath: '/projects/p1/workspaces/w1', readOnly: true },
    { folder: 'code', subPath: 'w2', mountPath: '/projects/p1/workspaces/w2', readOnly: true },
    { folder: 'place', mountPath: '/projects/p1', readOnly: false },
  ])
  expect(volumes.map(v => v.name)).toEqual(['code', 'place'])
  expect(volumeMounts.map(m => m.mountPath)).toEqual(['/projects/p1', '/projects/p1/workspaces/w1', '/projects/p1/workspaces/w2'])
})
