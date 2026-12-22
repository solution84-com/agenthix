import assert from 'node:assert/strict'
import { test } from 'node:test'
import { leftBelow, lockMoves, parseOutdated } from '../npm.mjs'

const lock = versions => ({ packages: { '': {}, ...Object.fromEntries(Object.entries(versions).map(([k, v]) => [`node_modules/${k}`, { version: v }])) } })

test('the packages a module names move version to version; the rest are counted @SC-2161', () => {
  const pkg = { dependencies: { zod: '^4.0.0', '@scope/a': '^1.0.0' }, devDependencies: { vitest: '^3.2.0' } }
  const before = lock({ zod: '4.1.0', '@scope/a': '1.0.0', vitest: '3.2.1', 'deep/x': '1.0.0', 'node_modules/b/node_modules/c': '2.0.0', gone: '1.0.0' })
  const after = lock({ zod: '4.1.5', '@scope/a': '1.0.0', vitest: '3.2.4', 'deep/x': '1.0.1', 'node_modules/b/node_modules/c': '2.0.0', added: '1.0.0' })
  assert.deepEqual(lockMoves('site', pkg, before, after), {
    moves: [
      { module: 'site', name: 'vitest', from: '3.2.1', to: '3.2.4' },
      { module: 'site', name: 'zod', from: '4.1.0', to: '4.1.5' },
    ],
    others: 3,
  })
})

test('nothing moved, nothing listed @SC-2161', () => {
  const pkg = { dependencies: { zod: '^4.0.0' } }
  assert.deepEqual(lockMoves('core', pkg, lock({ zod: '4.1.0' }), lock({ zod: '4.1.0' })), { moves: [], others: 0 })
})

test('a package whose locked version is below the newest its range allows is listed; one at it is not', () => {
  // npm outdated's current is what is installed, behind a lockfile-only update: the lockfile decides.
  const outdated = {
    zod: { current: '4.1.0', wanted: '4.1.5', latest: '5.0.0' },
    vitest: { current: '4.1.0', wanted: '4.1.12', latest: '5.1.2' },
    '@dicebear/core': { current: '9.4.2', wanted: '9.4.3', latest: '10.0.0' },
    gone: { wanted: '1.0.0', latest: '1.0.0' },
  }
  const after = lock({ zod: '4.1.0', vitest: '4.1.12', '@dicebear/core': '9.4.2' })
  assert.deepEqual(leftBelow('hq', after, outdated), [
    { module: 'hq', name: '@dicebear/core', at: '9.4.2', newest: '9.4.3' },
    { module: 'hq', name: 'zod', at: '4.1.0', newest: '4.1.5' },
  ])
})

test('a package several workspaces use is read at each entry\'s own location and listed once', () => {
  const at = key => `/work/hq/${key}`
  const outdated = {
    // Hoisted at 5.3.0, but both entries are nested copies at what their range allows: not listed.
    express: [
      { wanted: '5.1.0', latest: '5.3.0', dependent: 'server', location: at('.wasp/out/server/node_modules/express') },
      { wanted: '5.1.0', latest: '5.3.0', dependent: 'wasp', location: at('.wasp/out/sdk/wasp/node_modules/express') },
    ],
    // Left below for two dependents: listed once.
    '@types/node': [
      { wanted: '24.19.9', latest: '26.0.0', dependent: 'hq', location: at('node_modules/@types/node') },
      { wanted: '24.19.9', latest: '26.0.0', dependent: 'server', location: at('node_modules/@types/node') },
    ],
    // Left below for one dependent only.
    typescript: [
      { wanted: '6.0.3', latest: '7.0.0', dependent: 'hq', location: at('node_modules/typescript') },
      { wanted: '6.0.5', latest: '7.0.0', dependent: 'wasp', location: at('.wasp/out/sdk/wasp/node_modules/typescript') },
    ],
  }
  const after = lock({ express: '5.3.0', '@types/node': '24.19.5', typescript: '6.0.3' })
  after.packages['.wasp/out/server/node_modules/express'] = { version: '5.1.0' }
  after.packages['.wasp/out/sdk/wasp/node_modules/express'] = { version: '5.1.0' }
  after.packages['.wasp/out/sdk/wasp/node_modules/typescript'] = { version: '6.0.3' }
  assert.deepEqual(leftBelow('hq', after, outdated), [
    { module: 'hq', name: '@types/node', at: '24.19.5', newest: '24.19.9' },
    { module: 'hq', name: 'typescript', at: '6.0.3', newest: '6.0.5' },
  ])
})

test('npm outdated\'s error answer fails rather than reading as nothing left below', () => {
  const error = JSON.stringify({ error: { code: 'E503', summary: 'Service Unavailable', detail: '' } })
  assert.throws(() => parseOutdated(error), /npm outdated failed: Service Unavailable/)
  assert.deepEqual(parseOutdated(''), {})
  assert.deepEqual(parseOutdated('{"zod":{"wanted":"4.1.5"}}'), { zod: { wanted: '4.1.5' } })
})
