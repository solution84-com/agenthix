// The one path by which the cross-app harness starts an app (apps.ts): its command, the environment every child must
// have, and its log file.
import { spawn } from 'node:child_process'
import { appendFileSync, closeSync, mkdirSync, openSync } from 'node:fs'
import { join } from 'node:path'
import { HQ_STORAGE_DIR, HQ_TEST_DATABASE_URL, REPO_ROOT, SITE_ROOT_DIR, SITE_TEST_DATABASE_URL, TEST_DB_NAMES } from './env'
import { type AppHandle, type AppName, writePid } from './appProcess'

/**
 * Shared spawn path for both apps. Builds the child env itself rather than
 * trusting the caller to assemble it, so the properties every child MUST
 * have can't be forgotten by one call site:
 *   - SITE_ROOT pinned to the hermetic temp dir, for site — its runtime reads
 *     it directly for workspaces, files homes and task directories. hq no
 *     longer reads SITE_ROOT at all (it reaches no disk but its own), so
 *     pinning it on hq's child here is inert; kept because this function
 *     assigns the same base env to both children rather than because hq
 *     needs it. The assets-tree symlink globalSetup.ts sets up under this
 *     temp dir predates that too — see its own note.
 *   - DATABASE_URL pinned to the harness's own *_TEST_DATABASE_URL (the same
 *     URL db.ts's Prisma clients use) and TEST_DB_NAME to the run's database
 *     name — otherwise the wrapper (which merges process.env over its file env)
 *     can derive a different test database than the one the harness itself
 *     is asserting against, if a developer's shell happens to export either.
 * `extraEnv` carries only the per-app additions (ports, URLs); `stripKeys`
 * deletes ambient values that would otherwise leak through undetected.
 */
const HQ_BUILT = join(REPO_ROOT, 'scripts', 'regression', 'hq-built.mjs')
const START_COMMAND: Record<AppName, string[]> = {
  hq: ['node', 'scripts/test/with-test-db.mjs', 'node', HQ_BUILT],
  site: ['node', 'scripts/test/with-test-db.mjs', 'npm', 'run', 'dev'],
  relay: ['node', '--enable-source-maps', 'dist/relay.js'],
}

export function spawnApp(
  name: AppName,
  cwd: string,
  extraEnv: NodeJS.ProcessEnv,
  stripKeys: string[] = [],
): AppHandle {
  mkdirSync(SITE_ROOT_DIR, { recursive: true })
  const logPath = join(SITE_ROOT_DIR, `${name}.log`)
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...extraEnv,
    SITE_ROOT: SITE_ROOT_DIR,
  }
  if (name !== 'relay') {
    env.DATABASE_URL = name === 'hq' ? HQ_TEST_DATABASE_URL : SITE_TEST_DATABASE_URL
    // The wrapper swaps the database name for TEST_DB_NAME: the run's own (runDatabases.ts), never an ambient one.
    env.TEST_DB_NAME = name === 'hq' ? TEST_DB_NAMES.hq : TEST_DB_NAMES.site
  }
  // hq's own files, its log among them, go under the temp dir too: left to its
  // default they land in the checkout's hq/storage, beside a developer's HQ.
  if (name === 'hq') env.HQ_STORAGE_ROOT = HQ_STORAGE_DIR
  if (name === 'relay') delete env.TEST_DB_NAME
  for (const key of stripKeys) delete env[key]

  // Raw fds, not `stdio: 'pipe'` + a `.pipe()`'d WriteStream (plan 5f task 5's
  // own debugging — see the report for the full trace): 'pipe' mode makes the
  // SPAWNING process the pipe's reader, so the log file only fills because
  // that process forwards bytes into it. This app is `detached: true` and
  // meant to keep running across test FILES, each of which gets its own
  // vitest fork worker (tinypool) — when 01-registration's worker (the
  // process that called startHq()/startSite() for a mid-file restart) is
  // torn down by tinypool at that file's own boundary, the pipe's read end
  // dies with it. `detached` only isolates signal delivery (process groups),
  // not file descriptors — it does nothing to protect against this. The next
  // time hq/site writes a log line (its own request logging fires on nearly
  // every HTTP call, including the harness's own polling), the write hits a
  // broken pipe; Node's default EPIPE handling on an unhandled synchronous
  // stdout write is an uncaught exception, which exits the process outright,
  // with nothing left able to write the crash message to the now-broken pipe
  // itself — hence no trace in the log and a symptom indistinguishable from
  // an external SIGKILL. Opening the log file's fd directly and handing it to
  // `stdio` ties the child's stdout/stderr to the FILE at the kernel level,
  // with no process in the middle to die — the child then survives its own
  // spawner's exit exactly as a detached, independent process is supposed to.
  const outFd = openSync(logPath, 'a')
  const errFd = openSync(logPath, 'a')
  const [command, ...args] = START_COMMAND[name]
  const child = spawn(command, args, {
    cwd,
    env,
    detached: true,
    stdio: ['ignore', outFd, errFd],
  })
  // The child's own fd table now holds its dup of these — this process's
  // copies are only needed to hand off at spawn time.
  closeSync(outFd)
  closeSync(errFd)
  if (child.pid != null) writePid(name, child.pid)

  // J: a spawn-level failure (e.g. ENOENT — 'node' or the cwd not found)
  // fires 'error' on the ChildProcess, not through stdio (there's no process
  // yet to write to the log fds above) — left unhandled, that is an uncaught
  // exception in whichever process called spawnApp, which is a much less
  // useful failure than the plain "didn't become ready" pollUntilReady
  // already reports. Logged to the log file (best-effort — the child may
  // never have opened its own fd table at all) and to this process's own
  // stderr, then left to fall through to the readiness timeout.
  child.on('error', (err) => {
    const line = `[harness] child process 'error' event for ${name}: ${err.stack ?? err.message}\n`
    try {
      appendFileSync(logPath, line)
    } catch {
      // best effort — log file may be unreachable too
    }
    console.error(line.trimEnd())
  })

  return { child, logPath }
}
