// node scripts/affected.mjs <base> [<head>] [--json]   (or --all: a run that proves a commit whole)
// Which of the Checks workflow's jobs a change reaches, and why. Plain Node, no dependencies.
//
// Beside the modules' jobs it selects the suites that run in workflows Checks calls, each called workflow one job to
// Checks: `stacks` (the browser tests, sharded, and the cross-app suite, each on a stack of hq, a site and the relay)
// and `images` (each image built and started, the install and upgrade tests from those images, and the migration
// check). `selected` names jobs; `suites` names the suites of the called workflows that run.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PARTS_FILE, parsePartsFile } from './images/parts.mjs'

// A module's jobs, when they are not just its own name.
const EXTRA_JOBS = { hq: ['hq-integration'], site: ['site-integration'] }
// docs/guide/ is checked by these modules: hq checks the screenshot names and builds the platform guide agents read
// from it (its image part has docs/guide/ as an input), the Fleet Console builds its Help from it.
const GUIDE_MODULES = ['hq', 'console']
// What `checks.yml` has always treated as documentation: docs/ (the guide excepted), and the Markdown notes at the top
// of the repository, of each module and in .github/.
// What the dependency rules read: a package.json or lockfile, an .npmrc, a tsconfig, a Dockerfile, the Node version, a
// workflow, and the check itself.
const DEPENDENCY_FILES = /(^|\/)(package\.json|package-lock\.json|\.npmrc|tsconfig[^/]*\.json|Dockerfile[^/]*|[^/]+\.Dockerfile|\.nvmrc)$|^\.github\/workflows\/|^scripts\/deps\//
const DOCUMENTATION = /^([^/]+\.md|[^/]+\/[^/]+\.md|\.github\/[^/]+\.md|docs\/.*)$/
// Agents' instructions: the skills' Markdown, under .agents/ (and .claude/, which links to it). No build or test reads it.
const AGENT_NOTES = /^\.(agents|claude)\/.*\.md$/
// A workflow other than the Checks workflow itself (releases, the workflow lint, image publishing): none of the suites
// runs it, so it reaches only the dependency rules, which read every workflow, and the workflow lint, which is its own
// workflow. A change to checks.yml can change any job, so it still selects everything.
const OTHER_WORKFLOW = /^\.github\/workflows\/(?!checks(-[a-z-]+)?\.yml$)[^/]+$/
// The test cluster and its suite, which need nested virtualisation: run by hand on a dev machine (the testing-a-change
// skill), by no job of Checks. The site's job checks its types, so a change to the site's or core's shows there.
const CLUSTER_SUITE = /^(scripts|tests)\/cluster\//
// The Mac's helper for Computers, an internal alpha that no installation has: its tests (`swift test` in mac/) need a Mac and
// are run by hand, and so is the script that starts it.
const MAC_HELPER = /^mac\/|^scripts\/dev\/computers\.sh$/
// The Computer's image and the programs inside it: no module, tested by the site's suites, which run those programs
// against its own side of them, and by starting the image. Nothing an installation fetches at its install is in it.
const COMPUTER = 'computer/'
// Checks and the workflows it calls: a change to them can change any job, the called suites included.
const CHECKS_WORKFLOW = /^\.github\/workflows\/checks(-[a-z-]+)?\.yml$/

// The suites of the called workflows, by the job Checks sees for them.
export const SUITE_JOBS = {
  stacks: ['e2e', 'cross-app'],
  images: ['start-test', 'install-test', 'upgrade-test', 'migration-check'],
}
// As the regression selects them (scripts/regression/steps.mjs): the browser tests when hq's screens or ui are
// reached, the cross-app suite when either app or what they say to each other is.
const E2E_MODULES = ['hq', 'ui']
const CROSS_APP_MODULES = ['hq', 'site', 'core']
// The images' own machinery: a change to it is checked by every image and both installations.
const IMAGE_MACHINERY = /^(\.dockerignore$|scripts\/images\/|scripts\/install-test\/|scripts\/upgrade-test\/|hq\/e2e\/install\/)/
// What the upgrade test proves beyond the images (scripts/regression/changes.mjs): the migrations, the host service's
// upgrade, the Postgres image it names. The images it upgrades are hq's and the site's.
const UPGRADE_PATHS = /^(hq\/migrations\/|site\/migrations\/|host\/src\/upgrades\/|host\/src\/images\/published\.ts$|scripts\/upgrade-test\/)/
const UPGRADED_PARTS = ['hq-server', 'hq-web', 'site-server']
const MIGRATION_PATHS = /^(hq\/migrations\/|site\/migrations\/|scripts\/migration-check\/)/

/** { module: [modules it depends on] }, from each top-level package.json's `file:../<module>` dependencies. */
export function moduleDeps(root) {
  const dirs = fs.readdirSync(root, { withFileTypes: true })
    .filter(d => d.isDirectory() && fs.existsSync(path.join(root, d.name, 'package.json')))
    .map(d => d.name)
    .sort()
  const deps = {}
  for (const dir of dirs) {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, dir, 'package.json'), 'utf8'))
    const all = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.optionalDependencies, ...pkg.peerDependencies }
    deps[dir] = Object.values(all)
      .map(v => /^file:\.\.\/([^/]+)\/?$/.exec(String(v))?.[1])
      .filter(m => m && dirs.includes(m))
  }
  return deps
}

const jobsOf = module => [module, ...(EXTRA_JOBS[module] ?? [])]

/** Every module that depends on `module`, directly or not, with the chain that links them. */
function dependents(deps, module) {
  const found = new Map()
  const queue = [module]
  while (queue.length) {
    const current = queue.shift()
    for (const [name, needs] of Object.entries(deps)) {
      if (needs.includes(current) && name !== module && !found.has(name)) {
        found.set(name, current)
        queue.push(name)
      }
    }
  }
  return found
}

/**
 * The image parts whose packaging a path changes: the images' own scripts and the parts list (every part); a part's
 * Dockerfile or a file under a `docker/` folder of its inputs; a package's manifest or lockfile, a migration, the Node
 * version. A change to a part's source alone is proved by the module's own suites, and its image on the push to main.
 */
function imagePartsReached(parts, p) {
  if (IMAGE_MACHINERY.test(p) || p === PARTS_FILE || p === '.nvmrc') return Object.keys(parts)
  const packaging = /(^|\/)docker\/|(^|\/)(package\.json|package-lock\.json|\.npmrc)$|^(hq|site)\/migrations\//.test(p)
  return Object.entries(parts)
    .filter(([, part]) => part.dockerfile === p
      || (packaging && part.inputs.some(input => p.startsWith(input.endsWith('/') ? input : `${input}/`))))
    .map(([name]) => name)
}

/**
 * The selection for a list of changed paths. `all` forces everything (a manual run, or a base that is not known).
 * `parts` is scripts/images/parts.json's parts, which say what each image is built from.
 */
export function select({ deps, paths, all = false, allReason = 'a full run was asked for', parts = {} }) {
  const modules = Object.keys(deps)
  const suiteNames = Object.values(SUITE_JOBS).flat()
  const jobNames = ['secure-page', 'dependencies', ...modules.flatMap(jobsOf), ...suiteNames]
  const reasons = Object.fromEntries(jobNames.map(j => [j, []]))
  reasons['secure-page'].push('it always runs: it is cheap and reads the whole repository')

  const reachModule = (module, why) => {
    for (const job of jobsOf(module)) reasons[job].push(why)
    for (const [dependent, via] of dependents(deps, module)) {
      for (const job of jobsOf(dependent)) reasons[job].push(`${why}; ${dependent} depends on ${via}`)
    }
  }

  // Every suite of the called workflows, the images included: a full run, or a change to Checks itself.
  let everySuite = all ? allReason : null
  let everything = all ? allReason : null
  // Every path is read, even once one has selected everything: a later one may still reach the images.
  for (const p of paths.filter(Boolean)) {
    const top = p.split('/')[0]
    if (DEPENDENCY_FILES.test(p)) reasons.dependencies.push(`${p}: the dependency rules read it`)
    if (CHECKS_WORKFLOW.test(p)) everySuite = `${p}: the Checks workflow or one it calls changed`
    if (p.startsWith(COMPUTER)) {
      reachModule('site', `${p}: the site's suites run what is in a Computer`)
      reasons['start-test'].push(`${p}: the Computer's image is built from it`)
      continue
    }
    const imageParts = imagePartsReached(parts, p)
    if (imageParts.length) {
      const why = `${p}: ${IMAGE_MACHINERY.test(p) ? "the images' own scripts" : `how the ${imageParts.join(', ')} image${imageParts.length > 1 ? 's are' : ' is'} built`}`
      reasons['start-test'].push(why)
      reasons['install-test'].push(why)
      if (imageParts.some(part => UPGRADED_PARTS.includes(part))) reasons['upgrade-test'].push(why)
    }
    if (UPGRADE_PATHS.test(p)) reasons['upgrade-test'].push(`${p}: an installation's upgrade carries it`)
    if (MIGRATION_PATHS.test(p)) reasons['migration-check'].push(`${p}: a migration or its check`)
    if (p.startsWith('docs/guide/')) {
      for (const m of GUIDE_MODULES.filter(m => modules.includes(m))) reachModule(m, `${p}: the guide is checked by ${m}`)
    } else if (DOCUMENTATION.test(p) || AGENT_NOTES.test(p)) {
      // documentation alone selects nothing
    } else if (CLUSTER_SUITE.test(p) || MAC_HELPER.test(p)) {
      // no job runs it
    } else if (OTHER_WORKFLOW.test(p)) {
      // the dependency rules, selected above, are all the Checks workflow runs for it
    } else if (modules.includes(top) && p.includes('/')) {
      reachModule(top, `${p}: under ${top}`)
    } else if (!everything) {
      everything = `${p}: not documentation and not under a module, so it may reach any of them`
    }
  }
  if (everySuite && !everything) everything = everySuite
  if (everything) for (const job of jobNames) if (job !== 'secure-page' && !suiteNames.includes(job)) reasons[job].push(everything)
  if (everySuite) for (const job of suiteNames) reasons[job].push(everySuite)
  // The stacks follow the modules they boot: after the loop, so a path that selects everything reaches them too.
  for (const [suite, from] of [['e2e', E2E_MODULES], ['cross-app', CROSS_APP_MODULES]]) {
    const reached = from.filter(m => reasons[m]?.length)
    if (reached.length && !everySuite) reasons[suite].push(`${reached.join(', ')} ${reached.length > 1 ? 'are' : 'is'} reached`)
  }

  const jobs = Object.fromEntries(jobNames.map(j => {
    const why = [...new Set(reasons[j])]
    return [j, why.length ? { selected: true, reasons: why } : { selected: false, reasons: ['no changed path reaches it'] }]
  }))
  const suites = suiteNames.filter(j => jobs[j].selected)
  const selected = [
    ...jobNames.filter(j => jobs[j].selected && !suiteNames.includes(j)),
    ...Object.keys(SUITE_JOBS).filter(group => SUITE_JOBS[group].some(s => suites.includes(s))),
  ]
  return { everything: Boolean(everything), selected, suites, jobs }
}

export function describe(result) {
  return Object.entries(result.jobs).map(([job, { selected, reasons }]) => {
    const shown = reasons.slice(0, 3).join(' | ') + (reasons.length > 3 ? ` | and ${reasons.length - 3} more` : '')
    return `${selected ? 'run ' : 'skip'}  ${job}: ${shown}`
  })
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
}

export function main(argv, root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')) {
  const json = argv.includes('--json')
  const args = argv.filter(a => !a.startsWith('--'))
  const deps = moduleDeps(root)
  const { parts } = parsePartsFile(fs.readFileSync(path.join(root, PARTS_FILE), 'utf8'))
  let result
  if (argv.includes('--all')) {
    result = select({ deps, paths: [], all: true, parts })
  } else {
    const [base, head = 'HEAD'] = args
    let known = Boolean(base)
    try { if (known) git(['cat-file', '-e', `${base}^{commit}`], root) } catch { known = false }
    const paths = known ? git(['diff', '--name-only', base, head], root).split('\n').filter(Boolean) : []
    // Nothing to compare (no base, or no differing path) runs everything rather than nothing.
    result = known && paths.length
      ? select({ deps, paths, parts })
      : select({ deps, paths: [], all: true, parts, allReason: known ? 'the two commits do not differ in any path' : 'there is no earlier commit to compare with' })
  }
  process.stdout.write(json ? `${JSON.stringify(result)}\n` : `${describe(result).join('\n')}\n`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
