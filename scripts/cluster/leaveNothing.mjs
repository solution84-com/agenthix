// Deletes the machines a test made once the test's process has ended, however it ended: finished, failed, stopped with
// Ctrl-C or killed. A process of its own does it, outside the test's group so that what stops the test does not stop
// it; it learns of the end from its input, which closes with the test's process.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import * as machines from './machines.mjs'

/**
 * Wait for it before the first of these machines is made. Gives what to call once the test has deleted them itself:
 * nothing is left to do then, and a test started right after this one has machines of the same names.
 */
export async function deleteWhenThisEnds(names) {
  const watcher = spawn(process.execPath, [fileURLToPath(import.meta.url), ...names], { detached: true, stdio: ['pipe', 'pipe', 'inherit'] })
  await new Promise((ready, failed) => {
    watcher.on('error', failed).on('exit', code => failed(new Error(`Nothing would delete the machines of a stopped test: the watcher ended (${code})`)))
    watcher.stdout.once('data', ready)
  })
  watcher.unref()
  watcher.stdin.unref()
  watcher.stdout.destroy()
  return () => new Promise(told => {
    watcher.stdin.ref()
    watcher.stdin.end('deleted', told)
  })
}

/** Until none is there three times running: a start under way when the test ended can still make its machine. */
async function deleteAll(names) {
  for (let gone = 0, tries = 0; gone < 3 && tries < 60; tries++) {
    const there = names.filter(n => machines.list()[n])
    gone = there.length ? 0 : gone + 1
    for (const name of there) {
      try {
        machines.remove(name)
        console.error(`Deleted ${name}: the test that made it ended first.`)
      } catch (err) {
        if (tries === 59) console.error(err.message)
      }
    }
    if (gone < 3) await new Promise(r => setTimeout(r, 3000))
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // What stops a test may tell every process it started, this one too.
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => {})
  process.stdin.on('data', () => process.exit(0))
  process.stdin.on('end', () => void deleteAll(process.argv.slice(2)))
  process.stdout.write('ready')
}
