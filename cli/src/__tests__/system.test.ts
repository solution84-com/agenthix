import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it, expect, afterEach } from 'vitest'
import { nodeFiles } from '../system.js'

const made: string[] = []
afterEach(() => { for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true }) })

describe.skipIf(process.platform === 'win32')('the files auth login writes are their owner\'s alone @SC-2499', () => {
  it('makes the folder owner-only and the file readable by its owner alone, even over a file others could read', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-files-'))
    made.push(root)
    const file = path.join(root, 'agenthix-cli', 'token')
    fs.mkdirSync(path.dirname(file), { mode: 0o755 })
    fs.writeFileSync(file, 'old', { mode: 0o644 })
    nodeFiles.write(file, 'new\n')
    expect(fs.readFileSync(file, 'utf8')).toBe('new\n')
    expect(fs.statSync(file).mode & 0o777).toBe(0o600)
    expect(fs.statSync(path.dirname(file)).mode & 0o777).toBe(0o700)
    expect(fs.readdirSync(path.dirname(file))).toEqual(['token'])
    expect(nodeFiles.remove(file)).toBe(true)
    expect(nodeFiles.remove(file)).toBe(false)
  })
})
