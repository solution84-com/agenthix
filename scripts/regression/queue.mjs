// A machine whose heavy jobs take turns in a queue of its own: REGRESSION_QUEUE holds the command that starts a job
// there, such as `my-queue run --`. The runner then starts itself again through that command, once, and the run inside
// takes no lock: its turn is the queue's to give. Unset, as for most people, the runner uses the machine's heavy lock.
import { spawn } from 'node:child_process'
import { constants } from 'node:os'

/** Set for the run the queue started, so that it does not ask for a turn again. No step inherits it (steps.mjs). */
const INSIDE = 'REGRESSION_QUEUED'

export const insideQueue = (env = process.env) => env[INSIDE] === '1'

/** The queue's command as its words, or null: none is set, this run was started by it, or the run only prints. */
export function queueCommand(env, argv) {
  if (insideQueue(env) || argv.includes('--help') || argv.includes('--dry-run')) return null
  const words = (env.REGRESSION_QUEUE ?? '').trim().split(/\s+/).filter(Boolean)
  return words.length ? words : null
}

/**
 * Runs `command` (this runner again) through the queue's command and resolves to its exit code: 128 and the signal's
 * number when a signal ended it, 127 when the queue's command could not be started. Told to stop, it tells the queue
 * and waits for the run to clean up. Ctrl-C reaches the queue from the terminal too, so it is passed on as a TERM,
 * which a queue has to understand. The mark that the run is inside goes in the command itself: a queue may start its
 * jobs in an environment of its own, and a run without the mark would ask for another turn, for ever.
 */
export function runThroughQueue(queue, command, { env = process.env, stdio = 'inherit', on = process, say = console.error } = {}) {
  return new Promise((done) => {
    const [program, ...args] = queue
    const child = spawn(program, [...args, 'env', `${INSIDE}=1`, ...command], { env, stdio })
    const passed = { SIGINT: () => child.kill('SIGTERM'), SIGTERM: () => child.kill('SIGTERM'), SIGHUP: () => child.kill('SIGHUP') }
    for (const [signal, pass] of Object.entries(passed)) on.on(signal, pass)
    const end = (code) => {
      for (const [signal, pass] of Object.entries(passed)) on.off(signal, pass)
      done(code)
    }
    child.on('error', (err) => {
      say(`regression: REGRESSION_QUEUE's command did not start (${err.message}). Nothing was run.`)
      end(127)
    })
    child.on('exit', (code, signal) => end(code ?? 128 + (constants.signals[signal] ?? 0)))
  })
}
