// The files the test cluster is made from, its machines' system included, each checked against its pinned checksum
// (host/src/cluster/pins.ts, machines.mjs) before it is used. They are kept between runs in the checkout's cache, or in
// the folder TEST_CLUSTER_DOWNLOADS names, which must be there: a disk that is not connected is never written beside.
//
//   node scripts/cluster/downloads.mjs <address> <sha256>    prints the checked file's path
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'

const OWN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'node_modules', '.cache', 'cluster')

/** The folder a setting names, which is never made here. */
export function chosenFolder(setting) {
  const folder = process.env[setting]
  if (!folder) return null
  if (!path.isAbsolute(folder)) throw new Error(`${setting} is ${folder}. Give it a whole path, from /.`)
  if (!fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`${setting} is ${folder}, and there is no such folder. Connect its disk, or make the folder first. Nothing was written.`)
  }
  return folder
}

function downloadsFolder() {
  const chosen = chosenFolder('TEST_CLUSTER_DOWNLOADS')
  if (!chosen) fs.mkdirSync(OWN, { recursive: true })
  return chosen ?? OWN
}

async function sha256(file) {
  const hash = createHash('sha256')
  await pipeline(fs.createReadStream(file), hash)
  return hash.digest('hex')
}

/** The path of the checked file. A file that does not match is deleted, never used. */
export async function download(url, checksum) {
  const file = path.join(downloadsFolder(), `${checksum.slice(0, 12)}-${decodeURIComponent(url.split('/').pop())}`)
  if (fs.existsSync(file) && await sha256(file) === checksum) return file
  const answer = await fetch(url)
  if (!answer.ok || !answer.body) throw new Error(`${url} answered ${answer.status}`)
  await pipeline(Readable.fromWeb(answer.body), fs.createWriteStream(file))
  const got = await sha256(file)
  if (got !== checksum) {
    fs.rmSync(file)
    throw new Error(`${url} is not the content this release was tested with: ${got}, not ${checksum}`)
  }
  return file
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [url, checksum] = process.argv.slice(2)
  try {
    console.log(await download(url, checksum))
  } catch (err) {
    console.error(err.message)
    process.exit(1)
  }
}
