/**
 * One connection between the Site and something that listens in this Computer, when the Site asks for it: this connects to
 * both and joins them (site/src/computers/carries.ts). Nothing in this Computer can be connected to from outside.
 */
import http from 'node:http'
import net from 'node:net'

const NOTHING = 'Nothing answers on that port.'

function local(port) {
  return new Promise((resolve, reject) => {
    // A server may listen on either of the two addresses of `localhost`.
    const socket = net.connect({ port, host: 'localhost', autoSelectFamily: true, noDelay: true })
    socket.setTimeout(5000, () => socket.destroy(new Error('It did not answer in time')))
    socket.once('error', () => reject(new Error(NOTHING)))
    socket.once('connect', () => { socket.setTimeout(0); resolve(socket) })
  })
}

/**
 * Not `pipeline`: it destroys both once either has closed, and what the app said last may still be on its way. An app
 * that closes when it has answered is let end; only one that breaks off breaks the Site's off with it.
 */
function join(here, there) {
  here.pipe(there)
  there.pipe(here)
  here.on('error', () => {})
  there.on('error', () => {})
  here.once('close', () => { if (!here.readableEnded) there.destroy() })
  there.once('close', () => here.destroy())
}

/** Done once the two are joined; they go on by themselves. */
export async function carry(id, { port }, { site, headers }) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('That is not a port.')
  const here = await local(port)
  await new Promise((resolve, reject) => {
    const req = http.request(`${site}/carry/${id}`, { headers: { ...headers, connection: 'Upgrade', upgrade: 'agenthix-carry' } })
    const fail = (err) => { here.destroy(); reject(err) }
    req.once('error', fail)
    req.once('response', (res) => { res.resume(); fail(new Error(`The Site answered ${res.statusCode}`)) })
    req.once('upgrade', (_res, there, head) => {
      if (head.length) there.unshift(head)
      join(here, there)
      resolve()
    })
    req.end()
  })
  return { carried: true }
}
