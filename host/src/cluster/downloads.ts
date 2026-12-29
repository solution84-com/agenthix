/** K3s's files, each checked against its pinned checksum before it is used. */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

async function checksumOf(file: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(fs.createReadStream(file), hash)
  return hash.digest('hex')
}

/** `url`'s content at `file`. One that isn't what this release was tested with is deleted, never used. */
export async function download(url: string, checksum: string, file: string, get: typeof fetch = fetch): Promise<void> {
  if (fs.existsSync(file) && await checksumOf(file) === checksum) return
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const answer = await get(url)
  if (!answer.ok || !answer.body) throw new Error(`${url} answered ${answer.status}`)
  await pipeline(Readable.fromWeb(answer.body as Parameters<typeof Readable.fromWeb>[0]), fs.createWriteStream(file, { mode: 0o600 }))
  const got = await checksumOf(file)
  if (got !== checksum) {
    fs.rmSync(file)
    throw new Error(`${url} is not the content this release was tested with: ${got}, not ${checksum}`)
  }
}
