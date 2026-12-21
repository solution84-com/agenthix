import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { dockerConfigWithoutHelper, ownFolder } from '../dev/docker-config.mjs'

const UID = userInfo().uid

function home(config, folders = []) {
  const dir = mkdtempSync(join(tmpdir(), 'docker-config-test-'))
  mkdirSync(join(dir, '.docker'))
  if (config) writeFileSync(join(dir, '.docker', 'config.json'), JSON.stringify(config))
  for (const f of folders) mkdirSync(join(dir, '.docker', f))
  return dir
}

test('a configuration with a credential helper gets a copy without it, its contexts, plugins and builders linked', () => {
  const h = home({ credsStore: 'desktop', credHelpers: { 'x.io': 'osxkeychain' }, auths: { 'ghcr.io': {} }, currentContext: 'desktop-linux' },
    ['contexts', 'cli-plugins', 'buildx'])
  const tmp = mkdtempSync(join(tmpdir(), 'docker-config-out-'))
  const dir = dockerConfigWithoutHelper({ env: {}, home: h, tmp, uid: UID })
  assert.equal(dir, join(tmp, `docker-config-no-helper-${UID}`))
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')), { currentContext: 'desktop-linux' })
  for (const f of ['contexts', 'cli-plugins', 'buildx']) assert.equal(readlinkSync(join(dir, f)), join(h, '.docker', f))
  // A second run refreshes the same folder.
  assert.equal(dockerConfigWithoutHelper({ env: {}, home: h, tmp, uid: UID }), dir)
})

test('nothing is made when DOCKER_CONFIG is set, there is no configuration, or it names no helper', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'docker-config-out-'))
  assert.equal(dockerConfigWithoutHelper({ env: { DOCKER_CONFIG: '/mine' }, home: home({ credsStore: 'desktop' }), tmp }), null)
  assert.equal(dockerConfigWithoutHelper({ env: {}, home: home(null), tmp }), null)
  assert.equal(dockerConfigWithoutHelper({ env: {}, home: home({ currentContext: 'default' }), tmp }), null)
})

test('a folder already there is used only when it is this user\'s own, a real folder with mode 0700', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'docker-config-own-'))
  const ok = join(tmp, 'ok')
  assert.equal(ownFolder(ok, UID), ok)
  assert.equal(lstatSync(ok).mode & 0o777, 0o700)
  assert.equal(ownFolder(ok, UID), ok)
  // Another user's (by uid), one others may write in, and a link to a folder are each refused.
  assert.throws(() => ownFolder(ok, UID + 1), /not a folder of this user's own/)
  const open = join(tmp, 'open')
  mkdirSync(open)
  chmodSync(open, 0o777)
  assert.throws(() => ownFolder(open, UID), /mode 0700/)
  const link = join(tmp, 'link')
  symlinkSync(ok, link)
  assert.throws(() => ownFolder(link, UID), /not a folder/)
})

test('a real folder where a link goes, as Docker may make, is replaced by the link', () => {
  const h = home({ credsStore: 'desktop' }, ['contexts', 'cli-plugins'])
  const tmp = mkdtempSync(join(tmpdir(), 'docker-config-out-'))
  const dir = dockerConfigWithoutHelper({ env: {}, home: h, tmp, uid: UID })
  // ~/.docker/buildx did not exist, so no link was made, and Docker made a real folder in its place.
  mkdirSync(join(dir, 'buildx', 'instances'), { recursive: true })
  writeFileSync(join(dir, 'buildx', 'current'), '{}')
  mkdirSync(join(h, '.docker', 'buildx'))
  assert.equal(dockerConfigWithoutHelper({ env: {}, home: h, tmp, uid: UID }), dir)
  assert.equal(readlinkSync(join(dir, 'buildx')), join(h, '.docker', 'buildx'))
})
