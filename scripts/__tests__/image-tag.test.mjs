// node --test scripts/__tests__/image-tag.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { imageTag, testImage } from '../images/tag.mjs'

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })

test('a clone keeps `dev`, and each worktree has a tag of its own', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'image-tag-'))
  try {
    const clone = path.join(dir, 'clone')
    fs.mkdirSync(clone)
    assert.equal(imageTag({ cwd: clone, env: {} }), 'dev') // no Git at all
    git(clone, 'init', '-q')
    git(clone, 'commit', '-q', '--allow-empty', '-m', 'one')
    fs.mkdirSync(path.join(clone, 'inner'))
    const tag = (name) => {
      git(clone, 'worktree', 'add', '-q', '--detach', path.join(dir, 'w', name))
      return imageTag({ cwd: path.join(dir, 'w', name), env: {} })
    }
    assert.equal(imageTag({ cwd: clone, env: {} }), 'dev')
    assert.equal(imageTag({ cwd: path.join(clone, 'inner'), env: {} }), 'dev')
    const mine = tag('my-change')
    assert.match(mine, /^my-change-[0-9a-f]{8}$/)
    assert.match(tag('My change (2)'), /^my-change-2--[0-9a-f]{8}$/)
    assert.match(tag('.hidden'), /^hidden-[0-9a-f]{8}$/)
    assert.match(tag('dev'), /^dev-[0-9a-f]{8}$/)
    assert.match(tag('日本'), /^worktree-[0-9a-f]{8}$/)
    assert.notEqual(tag('中文'), imageTag({ cwd: path.join(dir, 'w', '日本'), env: {} }))
    assert.notEqual(tag('elsewhere/my-change'), mine) // the same folder name in another place
    assert.equal(testImage('host', { cwd: path.join(dir, 'w', 'my-change'), env: {} }), `imgtest/host:${mine}`)
    assert.equal(testImage('host', { cwd: clone, env: { TEST_IMAGE_TAG: 'mine' } }), 'imgtest/host:mine')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
