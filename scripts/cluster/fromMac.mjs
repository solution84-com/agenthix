// The install test's Mac that is outgrown (`install.mjs --from-mac`): an installation in Docker, as every Mac's is,
// with a project an agent worked on. Its backup is exported and restored on a new Linux machine, where the Site is a
// K3s cluster, and the agent works on the project again. The Mac is a Linux machine made to look like Docker's own there.
//
// The two halves also run apart, with a folder between them, for a new machine that is somewhere else or has another kind
// of processor (`--export-to <folder>`, then `--restore-from <folder>`). HQ is then given the new machine's address.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as machines from './machines.mjs'
import { find, inBrowser } from './second.mjs'

const PROJECT = { name: 'From the Mac', file: 'from-the-mac.txt' }
const say = line => console.log(`[from a Mac] ${line}`)

const on = (name, script, options) => machines.sh(name, script, options)
const typed = (name, args, ...lines) => on(name, `docker exec -i agenthix-host agenthix ${args}`, { input: `${lines.join('\n')}\n` })
const inDocker = name => on(name, "docker ps --format '{{.Names}}' | grep -- -site- || true")
/** What the restore needs to know: the export's file and key, HQ's address and the site's name. */
const NOTE = 'from-the-mac.json'

// The browser's steps for a project are the second machine's; here both are the one there is.
const steps = ({ hq, name, site, console: fleetConsole }) => inBrowser({ hq, first: name, second: name, console: fleetConsole, site: () => site, its: site })

/** An agent works on a project in Docker, and the backup of it all is written to `folder`, with its key. */
async function exportFromMac({ hq, name, console: fleetConsole, folder }) {
  if (!inDocker(name) || on(name, 'command -v k3s || true')) throw new Error('This machine does not run as a Mac does, so this proves nothing')
  const site = on(name, 'hostname')
  await steps({ hq, name, site, console: fleetConsole })('project', { INSTALL_TEST_PROJECT: PROJECT.name, INSTALL_TEST_FILE: PROJECT.file })
  say(`its backup is exported, from ${on(name, 'uname -m')}`)
  const said = typed(name, 'backup export', 'n', 'y')
  const [file, key] = [said.replace(/\n\s*/g, '').match(/\/[\w./-]*exports\/[\w.-]+?\.sealed/)?.[0], said.match(/Key: (\S.*)/)?.[1]?.trim()]
  if (!file || !key) throw new Error(`No export and key in:\n${said.replace(/Key: .*/, 'Key: (not shown)')}`)
  machines.copyFrom(name, file.replace(/^\/state\//, '/root/.agenthix/'), path.join(folder, path.basename(file)))
  fs.writeFileSync(path.join(folder, NOTE), JSON.stringify({ file: path.basename(file), key, hq, site }), { mode: 0o600 })
}

/** The export in `folder` restored on the new Linux machine `name`, which `start` makes. */
async function restoreOnLinux({ hq, name, console: fleetConsole, start, connected, folder }) {
  const { file, key, hq: before, site } = JSON.parse(fs.readFileSync(path.join(folder, NOTE), 'utf8'))
  say('a new Linux machine')
  await start()
  machines.copyTo(name, path.join(folder, file), `/root/${file}`)
  console.log(typed(name, `restore --from /root/${file}`, key, 'y'))
  // HQ comes back at the address it had, where nobody finds it on a machine with another.
  if (hq !== before) {
    say(`HQ moves from ${before} to ${hq}`)
    console.log(typed(name, `hq address ${hq} --yes`))
  }
  await connected()
  if (inDocker(name)) throw new Error('The site still runs in Docker')
  if (on(name, find(PROJECT.file)) !== 'of-this-project') throw new Error("The project's file did not come along")
  const step = steps({ hq, name, site, console: fleetConsole })
  await step('workAgain', { INSTALL_TEST_PROJECT: PROJECT.name, INSTALL_TEST_FILE: PROJECT.file })
  if (on(name, find(`again-${PROJECT.file}`)) !== 'back again') throw new Error('The agent did not work on the project')
  const agents = on(name, "k3s kubectl get pods -A -o jsonpath='{range .items[*]}{.metadata.namespace}{\"\\n\"}{end}' 2>/dev/null | grep ^agenthix-runs- || true")
  if (!agents) throw new Error('No agent ran in the cluster')
  // The Fleet Console has a route out, and signs in with HQ's account.
  await step('console')
  say(`the project, its agent and the Fleet Console work on Linux, on ${on(name, 'uname -m')}`)
}

/**
 * @param {{ hq: string, name: string, console: string, start(): Promise<void>, connected(): Promise<void>, install(): Promise<void>, exportTo?: string, restoreFrom?: string }} ask
 *   `install`: the installation in Docker, with its first account. `start`: a new machine with Docker and the host service alone.
 */
export async function macToLinux({ install, exportTo, restoreFrom, ...at }) {
  const folder = exportTo ?? restoreFrom ?? fs.mkdtempSync(path.join(os.tmpdir(), 'from-mac-'))
  try {
    if (!restoreFrom) {
      fs.mkdirSync(folder, { recursive: true })
      await install()
      await exportFromMac({ ...at, folder })
    }
    if (exportTo) return say(`its export is in ${folder}`)
    if (!restoreFrom) machines.remove(at.name)
    await restoreOnLinux({ ...at, folder })
  } finally {
    if (!exportTo && !restoreFrom) fs.rmSync(folder, { recursive: true, force: true })
  }
}
