/**
 * A Computer's clone, fetch or push of a workspace, done by the process of the machine that keeps the project's files.
 * A push waits its turn among what the Site itself does to that repository.
 */
import { once } from 'node:events'
import { PassThrough, type Readable } from 'node:stream'
import { inTurn } from '../server/branches/branchCalls'
import { serveGit, type GitServed, type GitServerAnswer, type GitServerAsk } from '../server/branches/gitServer'
import { homeLinks } from '../server/homes/homeLinks'
import { awayHomeOf } from '../server/homes/homes'
import { whileKept } from '../server/homes/moveLock'
import type { ContentHandler } from '../server/hq/content/contentMethods'
import { backUpSoon } from '../server/storage/backUpSoon'
import { getCodeDir } from '../server/storage/paths'
/** Between this Site's own processes alone. */
export const COMPUTER_GIT = 'computer.git'

type Work = { projectId: string; workspaceId: string; ask: GitServerAsk }

function serveHere({ projectId, workspaceId, ask }: Work, body: Readable): Promise<GitServed> {
  const serve = () => serveGit({ id: workspaceId, dir: getCodeDir({ workspaceId, ownerType: 'project', ownerId: projectId }) }, ask, body)
  // A push is in the repository by the time it is answered.
  return ask.op === 'push' ? inTurn(workspaceId, serve) : serve()
}

/** The machine's own process, asked by the Site's: its answer on the first line, then what Git is sent. */
export const serveGitToSite: ContentHandler = async (stream, params) => {
  const { answer, body } = await serveHere(params as Work, stream)
  stream.write(`${JSON.stringify(answer)}\n`)
  body.once('error', err => stream.destroy(err))
  body.pipe(stream)
  await once(stream, 'finish')
}

async function serveThere(machine: string, work: Work, body: Readable): Promise<GitServed> {
  const far = homeLinks()!.open(machine, COMPUTER_GIT, work)
  body.once('close', () => { if (!body.readableEnded) far.destroy() })
  body.pipe(far)
  let head = Buffer.alloc(0)
  return new Promise((resolve, reject) => {
    far.once('error', reject)
    far.once('end', () => reject(new Error('The machine that keeps the project ended its answer early')))
    far.on('data', function read(chunk: Buffer) {
      head = Buffer.concat([head, chunk])
      const at = head.indexOf(10)
      if (at < 0) return
      far.off('data', read)
      const rest = new PassThrough()
      rest.write(head.subarray(at + 1))
      far.once('error', err => rest.destroy(err))
      far.pipe(rest)
      rest.once('close', () => far.destroy())
      resolve({ answer: JSON.parse(head.subarray(0, at).toString('utf8')) as GitServerAnswer, body: rest })
    })
  })
}

/** `take` is given the answer, and the project stays on its machine until what it returns is done. */
export function computerGit(work: Work, body: Readable, take: (served: GitServed) => Promise<void>): Promise<void> {
  return whileKept(work.projectId, COMPUTER_GIT, async () => {
    const machine = homeLinks() ? awayHomeOf({ ownerType: 'project', ownerId: work.projectId }) : null
    const served = await (machine ? serveThere(machine, work, body) : serveHere(work, body))
    // What a Computer pushed is the only copy once the Computer is gone.
    if ('ok' in served.answer && served.answer.pushed?.length) await backUpSoon(work.projectId)
    await take(served)
  })
}
