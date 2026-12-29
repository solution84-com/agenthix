import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { joinTars } from '../joinTars'
import { tarOf } from './fakeRestic'

let dir: string
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'join-tars-')) })
afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }) })
const pieces = (bytes: Buffer, size: number) => (async function* () { for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size) })()
const whole = async (tars: Iterable<AsyncIterable<Buffer>>) => { const all: Buffer[] = []; for await (const b of joinTars(tars)) all.push(b); return Buffer.concat(all) }

it.each([7, 512, 100_000])('gives a tar that the machine reads, with every file of each, in pieces of %i bytes', async (size) => {
  const long = `${'folder-with-a-long-name/'.repeat(8)}file`
  const tars = [{ 'a/one': 'one', 'a/empty': '', [long]: 'x'.repeat(1025) }, { 'b/zeros': '\0'.repeat(2048), 'a/two': 'two' }].map((files, i) => {
    const at = path.join(dir, `${size}-${i}`)
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(at, name)), { recursive: true })
      fs.writeFileSync(path.join(at, name), text)
    }
    return pieces(execFileSync('tar', ['-C', at, '-cf', '-', '.'], { env: { ...process.env, COPYFILE_DISABLE: '1' } }), size)
  })
  const into = path.join(dir, `${size}-out`)
  fs.mkdirSync(into)
  execFileSync('tar', ['-C', into, '-xf', '-'], { input: await whole(tars) })
  const read = (name: string) => fs.readFileSync(path.join(into, name), 'utf8')
  expect([read('a/one'), read('a/empty'), read('a/two'), read(long).length, read('b/zeros').length]).toEqual(['one', '', 'two', 1025, 2048])
})

it('takes the size of a large file from the entry before it, which says it', async () => {
  const text = 'y'.repeat(600)
  const more = tarOf('more', '12 size=600\n').subarray(0, 1024)
  more.write('x', 156)
  const file = tarOf('large', text)
  file.write('00000000000\0', 124)
  const both = await whole([pieces(Buffer.concat([more, file]), 100), pieces(tarOf('next', 'z'), 100)])
  expect(both).toHaveLength(1024 + 512 + 1024 + 1024 + 1024)
})

it('refuses one that ends partway', async () => {
  await expect(whole([pieces(tarOf('a', 'text').subarray(0, 600), 100)])).rejects.toThrow('ends partway')
})
