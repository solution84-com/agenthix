// The last resort against orphaned apps: the process that owns the run's apps kills them when it ends without its
// teardown. Vitest's own SIGINT handler calls process.exit() synchronously on Ctrl-C, which skips awaiting globalSetup's
// teardown, and the apps, each in a process group of its own (spawnApp.ts), never receive the terminal's signal. 'exit'
// listeners do run during a synchronous process.exit(), so this is the only hook left that can reach the groups:
// best effort, synchronous.
//
// Armed only by globalSetup's process, never by a test-file worker. apps.ts is imported into every process that touches
// this harness, and a file that restarts an app mid-run (01-registration) holds that app's handle in its worker: armed
// there, the hook would fire when the worker ended, successfully, and kill the app under every file after it.

/**
 * `pids` is asked at the end, not now: a worker may have restarted an app since, and this process's own handle would
 * then name a process id the system may have given to something else. The pid file (appProcess.ts) names the latest.
 */
export function endAppsWithThisProcess(pids: () => (number | null | undefined)[]): void {
  // A closed terminal: vitest has no handler for it, and a process it ends runs no 'exit' listener.
  process.on('SIGHUP', () => process.exit(129))
  process.on('exit', () => {
    for (const pid of pids()) {
      if (pid == null) continue
      try {
        process.kill(-pid, 'SIGKILL')
      } catch {
        // already gone
      }
    }
  })
}
