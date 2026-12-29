// node --test scripts/__tests__/affected.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { SUITE_JOBS, describe, moduleDeps, select } from '../affected.mjs'

const deps = {
  console: ['core'], 'console-web': ['core', 'ui'], core: [], host: ['core'], hq: ['core', 'ui'], site: ['core'], ui: ['core'],
}
const run = (...paths) => select({ deps, paths })
const NO_MODULE_JOBS = ['console', 'console-web', 'core', 'host', 'hq', 'hq-integration', 'site', 'site-integration', 'ui']
const SUITES = Object.values(SUITE_JOBS).flat()
// A trimmed scripts/images/parts.json: what each image is built from.
const parts = {
  'hq-server': { dockerfile: 'hq/docker/Dockerfile', target: 'server', inputs: ['core/', 'ui/', 'hq/', 'docs/guide/'] },
  'site-server': { dockerfile: 'site/docker/Dockerfile', target: 'server', inputs: ['core/', 'site/'] },
  host: { dockerfile: 'host/docker/Dockerfile', target: 'host', inputs: ['core/', 'host/'] },
}
const runWithParts = (...paths) => select({ deps, paths, parts })

test('the dependency map is read from each package.json, never listed @SC-1260', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'affected-'))
  const make = (name, dependencies) => {
    fs.mkdirSync(path.join(root, name))
    fs.writeFileSync(path.join(root, name, 'package.json'), JSON.stringify({ name, dependencies }))
  }
  make('a', {})
  make('b', { x: 'file:../a', y: '^1.0.0' })
  make('c', { z: 'file:../b', gone: 'file:../missing' })
  fs.mkdirSync(path.join(root, 'no-package'))
  assert.deepEqual(moduleDeps(root), { a: [], b: ['a'], c: ['b'] })
})

test('the real repository: every module but core depends on core, hq and console-web on ui @SC-1260', () => {
  const real = moduleDeps(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'))
  assert.deepEqual(real.core, [])
  for (const m of ['ui', 'hq', 'site', 'host', 'console', 'console-web']) assert.ok(real[m].includes('core'), m)
  for (const m of ['hq', 'console-web']) assert.ok(real[m].includes('ui'), m)
})

test('a change under a module selects its jobs and its dependents, transitively @SC-1260', () => {
  const r = run('ui/src/Button.tsx')
  assert.deepEqual(r.selected, ['secure-page', 'console-web', 'hq', 'hq-integration', 'ui', 'stacks'].sort((a, b) => r.selected.indexOf(a) - r.selected.indexOf(b)))
  assert.ok(!r.jobs.site.selected && !r.jobs.host.selected && !r.jobs.core.selected)
  assert.match(r.jobs.hq.reasons[0], /ui\/src\/Button\.tsx: under ui; hq depends on ui/)
})

test('core reaches every module, and the integration suites come with hq and site @SC-1260', () => {
  const r = run('core/src/index.ts')
  assert.deepEqual(NO_MODULE_JOBS.filter(j => !r.jobs[j].selected), [])
  assert.ok(run('site/src/a.ts').jobs['site-integration'].selected)
  assert.ok(!run('site/src/a.ts').jobs['hq-integration'].selected)
  assert.ok(run('hq/src/a.ts').jobs['hq-integration'].selected)
  assert.ok(!run('host/src/a.ts').jobs['hq-integration'].selected)
})

test('the real repository: the command-line client is a module of its own, depending on no other @SC-1260', () => {
  const real = moduleDeps(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'))
  assert.deepEqual(real.cli, [])
  for (const [m, needs] of Object.entries(real)) assert.ok(!needs.includes('cli'), m)
})

test('a change under cli/ selects the cli job alone; a change to core does not reach it @SC-1260', () => {
  const withCli = { ...deps, cli: [] }
  const r = select({ deps: withCli, paths: ['cli/src/run.ts'] })
  assert.deepEqual(r.selected, ['secure-page', 'cli'])
  assert.match(r.jobs.cli.reasons[0], /cli\/src\/run\.ts: under cli/)
  assert.ok(!select({ deps: withCli, paths: ['core/src/index.ts'] }).jobs.cli.selected)
  assert.ok(select({ deps: withCli, paths: ['cli/package-lock.json'] }).jobs.dependencies.selected)
  assert.ok(select({ deps: withCli, paths: [], all: true }).jobs.cli.selected)
})

test('a nested path (site/opencode-plugin) belongs to its module @SC-1260', () => {
  const r = run('site/opencode-plugin/index.ts')
  assert.deepEqual(r.selected.filter(j => j !== 'secure-page'), ['site', 'site-integration', 'stacks'])
})

test('docs/guide selects hq and console, the rest of docs selects nothing @SC-1260', () => {
  const g = run('docs/guide/images/a.png')
  assert.deepEqual(g.selected.filter(j => j !== 'secure-page'), ['console', 'hq', 'hq-integration', 'stacks'])
  const d = run('docs/architecture/x.md', 'README.md', 'hq/AGENTS.md', '.github/CONTRIBUTING.md', 'docs/work/p/plan.md')
  assert.deepEqual(d.selected, ['secure-page'])
  assert.ok(!d.everything)
})

test('a guide page and the glossary select hq, the module that builds the platform guide from them @SC-1260', () => {
  for (const p of ['docs/guide/your-tools/providers.md', 'docs/guide/glossary.md']) {
    const r = run(p)
    assert.ok(r.jobs.hq.selected, p)
    assert.ok(r.jobs['hq-integration'].selected, p)
    assert.match(r.jobs.hq.reasons[0], /guide/)
  }
})

test('any other path selects everything: the root files, .github, scripts, tests, an unknown path @SC-1260', () => {
  for (const p of ['package.json', '.github/workflows/checks.yml', 'scripts/affected.mjs', 'tests/cross-app/a.test.ts', 'brand-new/file.ts', '.nvmrc', '.agents/skills/x/run.sh']) {
    const r = run(p)
    assert.ok(r.everything, p)
    assert.ok(r.jobs.dependencies.selected, p)
    assert.deepEqual(NO_MODULE_JOBS.filter(j => !r.jobs[j].selected), [], p)
    assert.match(r.jobs.core.reasons[0], new RegExp(p.replace(/[.]/g, '\\.')))
  }
})

test('a module path that is a bare file at the root of a module is code, not a note @SC-1260', () => {
  assert.ok(run('hq/main.wasp.ts').jobs.hq.selected)
  assert.ok(run('hq/package.json').jobs.hq.selected)
})

test('secure-page always runs, and --all selects everything @SC-1260', () => {
  assert.ok(run().jobs['secure-page'].selected)
  const all = select({ deps, paths: [], all: true })
  assert.deepEqual(all.selected.slice(-2), ['stacks', 'images'])
  assert.equal(all.selected.length, NO_MODULE_JOBS.length + 4)
  assert.deepEqual(all.suites, SUITES)
})

test('the readable lines give a reason for each job, selected or not @SC-1260', () => {
  const lines = describe(run('host/src/a.ts'))
  assert.equal(lines.length, NO_MODULE_JOBS.length + 2 + SUITES.length)
  assert.ok(lines.some(l => l.startsWith('run   host: host/src/a.ts: under host')))
  assert.ok(lines.some(l => l.startsWith('skip  hq: no changed path reaches it')))
})

test('a file the dependency rules read selects that job, and a source file or note does not @SC-1260', () => {
  for (const p of ['hq/package.json', 'site/package-lock.json', 'hq/.npmrc', 'ui/tsconfig.json', 'hq/docker/Dockerfile', 'site/Dockerfile.test', '.github/workflows/checks.yml', 'scripts/deps/check.mjs', 'core/package.json']) {
    assert.ok(run(p).jobs.dependencies.selected, p)
  }
  for (const p of ['hq/src/a.ts', 'docs/architecture/x.md', 'ui/README.md']) assert.ok(!run(p).jobs.dependencies.selected, p)
  assert.match(run('hq/package.json').jobs.dependencies.reasons[0], /hq\/package\.json: the dependency rules read it/)
  assert.ok(run('.nvmrc').jobs.dependencies.selected)
})

test("the skills' Markdown under .agents or .claude is documentation: it selects nothing @SC-1260", () => {
  for (const p of ['.agents/skills/planned-work/SKILL.md', '.claude/skills/writing-in-public/SKILL.md', '.agents/skills/a/b/notes.md']) {
    const r = run(p)
    assert.ok(!r.everything, p)
    assert.deepEqual(r.selected, ['secure-page'], p)
  }
})

test('a workflow other than checks.yml selects the dependency rules only; checks.yml selects everything @SC-1260', () => {
  for (const p of ['.github/workflows/release.yml', '.github/workflows/lint-workflows.yml', '.github/workflows/install-test.yml']) {
    const r = run(p)
    assert.ok(!r.everything, p)
    assert.deepEqual(r.selected, ['secure-page', 'dependencies'], p)
  }
  assert.ok(run('.github/workflows/checks.yml').everything)
})

test('the browser tests come with hq or ui, the cross-app suite with hq, the site or core; both run as the job stacks', () => {
  assert.deepEqual(run('hq/src/a.ts').suites, ['e2e', 'cross-app'])
  assert.deepEqual(run('ui/src/a.tsx').suites, ['e2e', 'cross-app'])
  assert.deepEqual(run('site/src/a.ts').suites, ['cross-app'])
  assert.deepEqual(run('host/src/a.ts').suites, [])
  assert.ok(!run('host/src/a.ts').selected.includes('stacks'))
  assert.match(run('site/src/a.ts').jobs['cross-app'].reasons[0], /site is reached/)
  // A path that may reach anything reaches both, through hq.
  assert.deepEqual(run('scripts/regression/e2e-stack.mjs').suites, ['e2e', 'cross-app'])
})

test("a change to a module's source alone builds no image; its packaging, a manifest or a migration does", () => {
  assert.deepEqual(runWithParts('hq/src/a.ts', 'site/src/b.ts', 'host/src/c.ts').suites, ['e2e', 'cross-app'])
  for (const p of ['hq/docker/Dockerfile', 'host/docker/entry.sh', 'site/package-lock.json', 'core/package.json', 'hq/migrations/2026_x/migration.sql']) {
    const r = runWithParts(p)
    assert.ok(r.suites.includes('start-test') && r.suites.includes('install-test'), p)
    assert.ok(r.selected.includes('images'), p)
  }
  assert.match(runWithParts('host/docker/entry.sh').jobs['start-test'].reasons[0], /host\/docker\/entry\.sh: how the host image is built/)
  assert.ok(!runWithParts('docs/guide/a.md').suites.includes('start-test'))
  assert.ok(!runWithParts('README.md').selected.includes('images'))
})

test("the Mac's helper and its script reach no more than a note does: no installation has it, and its tests are run by hand", () => {
  for (const p of ['mac/Sources/Computers/Wall.swift', 'mac/Package.swift', 'scripts/dev/computers.sh']) assert.deepEqual(runWithParts(p).selected, runWithParts('README.md').selected, p)
})

test("what is in a Computer runs the site's suites and starts the images, and installs nothing", () => {
  const r = runWithParts('computer/system/usr/local/lib/agenthix/save-work.mjs')
  assert.deepEqual([r.everything, r.suites], [false, ['cross-app', 'start-test']])
  assert.ok(r.selected.includes('site') && !r.selected.includes('hq'))
  assert.ok(runWithParts('computer/docker/Dockerfile').selected.includes('dependencies'))
})

test("the images' own scripts and the parts list start every image and both installations", () => {
  for (const p of ['scripts/images/start-test.sh', 'scripts/images/parts.json', 'scripts/install-test/run.sh', 'scripts/upgrade-test/run.sh', 'hq/e2e/install/a.spec.ts', '.dockerignore', '.nvmrc']) {
    const r = runWithParts(p)
    for (const s of ['start-test', 'install-test', 'upgrade-test']) assert.ok(r.suites.includes(s), `${p} ${s}`)
  }
})

test("the upgrade test runs for hq's and the site's packaging, a migration, the host service's upgrade or its Postgres image", () => {
  for (const p of ['hq/docker/Dockerfile', 'site/package.json', 'site/migrations/x/migration.sql', 'host/src/upgrades/a.ts', 'host/src/images/published.ts']) {
    assert.ok(runWithParts(p).suites.includes('upgrade-test'), p)
  }
  assert.ok(!runWithParts('host/docker/Dockerfile').suites.includes('upgrade-test'))
  assert.ok(!runWithParts('hq/src/a.ts').suites.includes('upgrade-test'))
})

test('the migration check runs for a migration or the check itself, and only then', () => {
  for (const p of ['hq/migrations/x/migration.sql', 'site/migrations/x/migration.sql', 'scripts/migration-check/run.sh']) {
    assert.deepEqual(runWithParts(p).suites.filter(s => s === 'migration-check'), ['migration-check'], p)
  }
  assert.ok(!runWithParts('hq/docker/Dockerfile').suites.includes('migration-check'))
})

test('every path is read even after one selects everything, so a later migration still reaches the images', () => {
  const r = runWithParts('scripts/affected.mjs', 'site/migrations/x/migration.sql')
  assert.ok(r.everything)
  assert.ok(r.suites.includes('migration-check') && r.suites.includes('upgrade-test'))
})

test('a change to Checks or a workflow it calls runs every suite; another workflow runs none', () => {
  for (const p of ['.github/workflows/checks.yml', '.github/workflows/checks-stacks.yml', '.github/workflows/checks-images.yml']) {
    const r = runWithParts(p)
    assert.ok(r.everything, p)
    assert.deepEqual(r.suites, SUITES, p)
  }
  assert.deepEqual(runWithParts('.github/workflows/release.yml').suites, [])
})
