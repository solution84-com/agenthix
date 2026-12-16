/** The client's effects on this computer, for main.ts: its files and its standard input. */
import fs from 'node:fs'
import path from 'node:path'
import { UsageError } from './commands.js'
import type { FileAccess } from './token.js'

export type Stdin = {
  /** Whether a person is typing at it. */
  isTTY: boolean
  /** All of it, to its end. */
  read(): Promise<string>
  /** One line a person types, not shown as they type it. */
  hidden(prompt: string): Promise<string>
}

const windows = process.platform === 'win32'

export const nodeFiles: FileAccess = {
  read(file) {
    try {
      return fs.readFileSync(file, 'utf8')
    } catch {
      return null
    }
  },
  mode(file) {
    if (windows) return null
    const stat = fs.statSync(file)
    return { mode: stat.mode, uid: stat.uid }
  },
  uid: () => (typeof process.getuid === 'function' ? process.getuid() : null),
  write(file, text) {
    const dir = path.dirname(file)
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    if (!windows) fs.chmodSync(dir, 0o700)
    // Written beside it and moved over it, so a file there before, whatever its permissions, is replaced whole.
    const next = path.join(dir, `.${path.basename(file)}.${process.pid}`)
    fs.rmSync(next, { force: true })
    fs.writeFileSync(next, text, { mode: 0o600, flag: 'wx' })
    fs.renameSync(next, file)
  },
  remove(file) {
    try {
      fs.unlinkSync(file)
      return true
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false
      throw err
    }
  },
}

export const nodeStdin: Stdin = {
  isTTY: Boolean(process.stdin.isTTY),
  async read() {
    const chunks: Buffer[] = []
    for await (const chunk of process.stdin) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
    return Buffer.concat(chunks).toString('utf8')
  },
  hidden(prompt) {
    const input = process.stdin
    return new Promise((resolve, reject) => {
      let value = ''
      const finish = (end: () => void) => {
        input.off('data', onData)
        input.setRawMode(false)
        input.pause()
        process.stderr.write('\n')
        end()
      }
      const onData = (chunk: string) => {
        for (const ch of chunk) {
          if (ch === '\r' || ch === '\n') return finish(() => resolve(value))
          if (ch === '\u0003' || ch === '\u0004') return finish(() => reject(new UsageError('Cancelled: nothing was saved.')))
          if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1)
          else if (ch >= ' ') value += ch
        }
      }
      process.stderr.write(prompt)
      input.setEncoding('utf8')
      input.setRawMode(true)
      input.resume()
      input.on('data', onData)
    })
  },
}
