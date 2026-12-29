// Vitest global setup for a suite that starts containers (the site's and the host service's container tests, and the
// cross-app tests): whatever way the run ends, the containers and networks it made go with it. A file's own teardown
// removes them after a normal run; a run that is stopped or killed never reaches it.
//
// What the run made is known by two marks. `docker` is found through PATH everywhere in these suites, so a small command
// put first there adds a label holding the run's id to every container and network made through it. What a host service under
// test makes from inside its container carries no such label but a name prefix of the run's own, noted in the file
// TEST_CONTAINERS_PREFIXES names (host/src/__tests__/containerGuard.ts); its few unnamed helpers remove themselves (--rm). A separate process removes both (watch.mjs).
// Nothing else is matched, and no volume, image or setting is touched.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dockerConfigWithoutHelper } from '../dev/docker-config.mjs'

export const LABEL = 'agenthix-test-run'
const FOLDER = 'test-containers-'
const WATCH = fileURLToPath(new URL('./watch.mjs', import.meta.url))
const quoted = (s) => `'${s.replaceAll("'", `'\\''`)}'`

/**
 * The `docker` the run's processes find first. Once the run has ended it starts nothing: a worker, or an app of the
 * cross-app tests, may outlive a run that was killed. So its folder stays after such a run, for a later one to remove.
 */
export const command = (docker, dir, id) => `#!/bin/sh
ended() {
  [ ! -e ${quoted(join(dir, 'ended'))} ] && return
  echo 'docker: the test run that asked for this has ended' >&2
  exit 125
}
case "$1 $2" in
  'container run' | 'container create' | 'network create') group=$1; verb=$2; shift 2; ended; exec ${quoted(docker)} "$group" "$verb" --label ${LABEL}=${id} "$@" ;;
  'run '* | 'create '*) verb=$1; shift; ended; exec ${quoted(docker)} "$verb" --label ${LABEL}=${id} "$@" ;;
  'compose '*) case " $* " in *' up '* | *' run '* | *' create '*) ended ;; esac ;;
esac
exec ${quoted(docker)} "$@"
`

const KEPT_MS = 24 * 60 * 60 * 1000

/** The folders of runs that were killed more than a day ago. */
function removeOldFolders() {
  for (const name of readdirSync(tmpdir())) {
    if (!name.startsWith(FOLDER)) continue
    try {
      if (Date.now() - statSync(join(tmpdir(), name, 'ended')).mtimeMs > KEPT_MS) rmSync(join(tmpdir(), name), { recursive: true, force: true })
    } catch { /* its run has not ended, or it is gone */ }
  }
}

export default function setup() {
  const found = spawnSync('sh', ['-c', 'command -v docker'], { encoding: 'utf8' }).stdout.trim()
  if (!found) return // no Docker here: the run makes nothing in it
  // A credential helper can wait for ever with no terminal; the images these suites pull are public.
  const config = dockerConfigWithoutHelper()
  if (config) process.env.DOCKER_CONFIG = config
  removeOldFolders()
  const id = randomBytes(8).toString('hex')
  const dir = realpathSync(mkdtempSync(join(tmpdir(), FOLDER)))
  mkdirSync(join(dir, 'bin'))
  writeFileSync(join(dir, 'bin/docker'), command(found, dir, id))
  chmodSync(join(dir, 'bin/docker'), 0o755)
  const prefixes = join(dir, 'prefixes')
  writeFileSync(prefixes, '')
  // Its input is the run's life: it closes however this process ends. In a session of its own, so that neither a closed
  // terminal nor a stop sent to the run's process group reaches it.
  const watcher = spawn(process.execPath, [WATCH, found, dir, id], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] })
  watcher.unref()
  watcher.stdin.unref()
  watcher.stdin.on('error', () => {})
  process.env.PATH = `${join(dir, 'bin')}${delimiter}${process.env.PATH}`
  process.env.TEST_CONTAINERS_PREFIXES = prefixes
  return () => new Promise((done) => {
    if (watcher.exitCode !== null || watcher.signalCode !== null) return done()
    watcher.ref()
    watcher.once('exit', () => done())
    watcher.stdin.end('finished')
  })
}
