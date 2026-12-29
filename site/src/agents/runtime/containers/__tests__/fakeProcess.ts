import type { ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'

/** A child process whose streams and end a test drives itself. */
export function fakeProcess(pid: number | undefined = 1) {
  const child = Object.assign(new EventEmitter(), {
    pid, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), killed: [] as unknown[],
    kill(signal?: unknown) { this.killed.push(signal); return true },
  })
  return { child: child as unknown as ChildProcess, control: child }
}

/** A child process that writes what `answer` gives and ends well, or fails to start when it rejects. */
export function processAnswering(answer: Promise<{ stdout: string; stderr: string }>): ChildProcess {
  const { child, control } = fakeProcess()
  answer.then(({ stdout, stderr }) => {
    control.stdout.end(stdout)
    control.stderr.end(stderr)
    setImmediate(() => control.emit('close', 0))
  }, err => control.emit('error', err))
  return child
}
