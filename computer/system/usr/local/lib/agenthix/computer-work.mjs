/**
 * Asks the Site what it wants of this Computer, for as long as the Computer runs: nothing here listens, so the Site can
 * only answer (site/src/computers/errands.ts). As the user who works here, whose own secret it asks with. Several things
 * are done at once. Each is done once and its answer is sent until it has arrived, whatever becomes of a connection.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { carry } from './carry.mjs'
import { saveWork } from './save-work.mjs'
import { isTool, Refused, use } from './tools.mjs'

const home = os.homedir()
const { site, computerId, secret } = JSON.parse(fs.readFileSync(path.join(home, '.agenthix.json'), 'utf8'))
const basic = Buffer.from(`${computerId}:${secret}`).toString('base64')
const headers = { authorization: `Basic ${basic}` }

/** What an agent is answered goes on to its model, and this Computer's own secret has no business there. */
const withoutSecret = (answer) => {
  let text = JSON.stringify(answer)
  for (const mine of [secret, basic]) text = text.split(mine).join('[this Computer\'s own secret]')
  return JSON.parse(text)
}

async function does(id, ask, args) {
  if (ask === 'save') return saveWork(home, computerId)
  if (ask === 'carry') return carry(id, args, { site, headers }).catch((err) => { throw new Refused(err.message) })
  if (!isTool(ask)) throw new Refused(`This Computer does not know how to ${ask}.`)
  return use(ask, args, id)
}

const inHand = new Set()
const answers = new Map()
let asking = new AbortController()

async function take({ id, ask, args }) {
  if (inHand.has(id)) return
  inHand.add(id)
  const answer = await does(id, ask, args ?? {}).catch(err => ({ refused: err instanceof Refused ? err.message : `It failed: ${String(err.stderr || err.message).slice(-1000)}` }))
  answers.set(id, withoutSecret(answer))
  // The Site has the connection already: this can wait for the next time it is asked.
  if (!answer.carried) asking.abort()
}

for (;;) {
  asking = new AbortController()
  const sent = [...answers].map(([id, answer]) => ({ id, answer }))
  try {
    const res = await fetch(`${site}/work`, { method: 'POST', headers, body: JSON.stringify({ inHand: [...inHand], answers: sent }), signal: AbortSignal.any([asking.signal, AbortSignal.timeout(35_000)]) })
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
    const { errands = [] } = await res.json()
    for (const { id } of sent) { answers.delete(id); inHand.delete(id) }
    for (const errand of errands) void take(errand)
  } catch (err) {
    if (asking.signal.aborted) continue
    console.log(`Not asked: ${err.message}`)
    await wait(2000)
  }
}
