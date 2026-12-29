/** How a test asks a stand-in: one JSON request and one answer on a socket inside its pod, by a second process there. */
import fs from 'node:fs'
import net from 'node:net'

const SOCKET = '/tmp/stand-in.sock'

export function answers<A extends { do: string }>(does: Record<string, (ask: A) => Promise<unknown>>): void {
  fs.rmSync(SOCKET, { force: true })
  net.createServer({ allowHalfOpen: true }, socket => {
    let text = ''
    socket.on('data', d => { text += d })
    socket.on('end', () => {
      const ask = JSON.parse(text) as A
      does[ask.do]!(ask).then(ok => ({ ok }), (err: Error) => ({ error: err.message })).then(answer => socket.end(JSON.stringify(answer)), () => socket.destroy())
    })
  }).listen(SOCKET, () => console.log('ready'))
}

export function askOne(request: string): void {
  const socket = net.connect(SOCKET, () => socket.end(request))
  socket.pipe(process.stdout)
}
