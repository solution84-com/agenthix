---
name: testing-a-change
description: Use when deciding which tests to run and when — while working, before a pull request, before a unit of work merges to main, and for the full regression — and whenever a test calls a real model. Covers verifying by running things, the regression map (scripts/affected.mjs), image start and install tests, the Preview pass (the browser and cross-app suites with every flag at preview on), and the baseline model for model checks.
---

# Testing a change

## Verify by running things

- **Types:** `npm run typecheck` in the module (`npx tsc --noEmit` in `ui/`; in `hq/` a bare `npx tsc --noEmit` checks
  nothing).
- **Logic:** the test suite. **A file's contents:** read it.
- Never "verify" with a script that prints a conclusion written in advance.

## Which tests, when

**The dev machine runs only what changed; CI runs everything the change reaches.** The machine stays free for other
work running beside it, and CI's machines run the long suites side by side.

| When | Where | Runs |
|---|---|---|
| **While working, and before each push** | The dev machine | The tests of the files you touched, the typecheck of each module you touched, and the e2e specs of a screen you changed. On a machine that other work shares, they take turns (*Sharing the machine*, below). Nothing else |
| **Each pull request** | CI (*Checks*) | Everything the change reaches (below), the browser and cross-app suites included, split over machines, with the flags as shipped, and run again as the Preview pass (every flag at preview switched on) while some flag is at preview; the images with their start, install and upgrade tests when how an image is built changes. *All checks passed* is the merge gate |
| **Each merge to `main`** | CI | Nothing again when the pull request proved the same tree, except the images rebuilt to save their cache when the merge reached them. A push whose tree no pull request proved runs what it reaches |
| **A release** | CI and the `releasing` skill | `main` passing, the QA audit, the upgrade test and the model checks; the *Release* workflow also captures the guide's screenshots and runs host's and the site's container suites |

**Push often.** A pull request's checks are the regression: push once the files' own tests and the typecheck pass, and
fix what CI finds on the branch. A draft runs no checks; mark it ready for review to start them. There is no nightly
run.

**In CI only at a release** — *Release* runs these, and a pull request's checks don't, so run them on the dev machine
when a change reaches them:

- the user guide's screenshot capture (`scripts/guide/capture.mjs`) and its comparison with the released screenshots
  (`npm run guide:compare` in hq), when a screen a recipe shows changed;
- host's and the site's container suites (`npm run test:container` in each), when what they test changed. Release runs
  them on Linux against the candidate's images, and fails on a test they skip as well as one that fails; a suite run by
  hand skips, silently, each test whose image is missing, so name the images you built (`AGENT_IMAGE`,
  `AGENT_TEST_IMAGE`, `EXECUTOR_TEST_IMAGE`, `HOST_IMAGE`, `CONSOLE_IMAGE`) and read the skipped count. Docker Desktop
  on a Mac fails some of the site's tests that pass on Linux.

**On the dev machine only, by hand** — the isolation suite, `tests/cluster/`, which proves on a real two-machine K3s
cluster that a run and a Computer reach only what they may. No CI job runs it: it needs machines that can start virtual
machines. Run it when a change reaches `host/src/cluster/`, `host/src/admission/`, `site/src/agents/cluster/`, core's
`cluster/`, or the K3s or KubeVirt version:

```bash
node scripts/cluster/cluster.mjs up     # two virtual machines, 11 GB of memory while up (needs Lima)
scripts/images/start-test-all.sh host                         # the signing check's image
(cd tests/cluster && npm ci && npm test && npm run prove)     # prove: each guard left out must fail its own tests
node scripts/cluster/cluster.mjs stop                         # or down, which deletes them
```

`tests/cluster/computer-heavy-work.test.ts` is left out of `npm test`: it builds hq and runs its browser tests on a real
Computer, which needs a machine of 24 GB or more. The file says how to run it, and how to only measure a Computer's speed.
A machine that is itself a virtual one, as on a Mac, makes a Computer several times slower: judge its speed on a server.

What it downloads, the machines' system included, is kept in the checkout's `node_modules/.cache/cluster` (up to 2 GB). To keep
it on another disk, name a folder there in `TEST_CLUSTER_DOWNLOADS`, and one for the machines in Lima's own `LIMA_HOME`. Make
both first: when one is missing, as when its disk is not connected, the scripts stop and write nothing.

**The install test on new machines**, by hand too, since CI has only one: `scripts/cluster/install.mjs`, from this
checkout's images. Run the one whose part of the host service changed. Each takes 10 to 30 minutes and makes machines of
its own, which it deletes once it passes. Run them, and the cluster above, one at a time, through the machine's queue if it
has one. **Build and download first, as steps of their own**, so that the test, which needs
most of the computer's memory, never holds it while it waits for a network. `--download`, beside any form, has the new
machines download everything themselves instead, as a person's does: once for each release, and otherwise not:

```bash
scripts/images/start-test-all.sh host site-server agent executor         # and those the form of the test asks for
node scripts/cluster/base.mjs                                            # the kept machine they are copied from, with every download in it
node scripts/cluster/install.mjs --two             # a machine added, lost, taken out; hourly backups; restores
node scripts/cluster/install.mjs --from-older-k3s  # an upgrade that moves K3s on both: when its version changes
node scripts/cluster/install.mjs --first-lost      # the first machine is lost, and the Site restored on a new one
node scripts/cluster/install.mjs --computers       # a project's secrets, from the Vault's switch to a command on a Computer
node scripts/cluster/install.mjs --computer-leaves # a machine is taken out while a Computer with unsaved work runs on it
```

**What a change reaches.** `node scripts/affected.mjs <base>` names the modules, suites and image checks, a module's
dependents too; any path it has not seen selects everything. *Checks* runs from it:

- those modules' typechecks, unit and integration suites, and the builds CI makes of them;
- the cross-app suite when `hq`, `site` or `core` is reached;
- hq's e2e tests, its `not-secure` project included, when `hq` or `ui` is reached;
- when how an image is built changed (a Dockerfile, a part's `docker/` folder, a package or lock file, a migration,
  `.nvmrc`, the image or install scripts): every image built and start-tested, then the install test;
- the upgrade test when what it proves changed: a migration, the host service's upgrade (`host/src/upgrades/`), or an
  image an installation runs (hq's and the site's packaging, or the Postgres image `host/src/images/published.ts` names);
- the migration check when `hq/migrations/` or `site/migrations/` changed;
- the dependency rules and the workflows' lint when the `dependencies` job is reached.

Both upgrade-proving checks start from the newest release tag (`git describe --tags --match 'v*' --abbrev=0`) unless
`MIGRATION_CHECK_FROM` or `UPGRADE_TEST_FROM` says otherwise.

**A new worktree has no installs**: `scripts/dev/worktree-setup.sh` installs core, ui, hq, the site and the relay
as CI does, and builds hq's server for the browser tests' stacks (name modules to install only those). hq's typecheck and build raise Node's heap cap to the 6 GB they need when it is lower (`scripts/dev/heap.mjs`). **A changed screen's specs** run on a stack of their own, beside the
development servers: `node scripts/regression/e2e-stack.mjs --flags shipped --out <folder> --spec <file>[:line]`
(repeatable). Its test databases go on the development database servers (`docker compose up -d hq-db site-db`) unless
`TEST_DB_SERVER_URL` names another. **A CI failure is reproduced** the same way, or with the committed runner below, `--only` the failing step;
`--shard I/N` runs one browser-test shard as CI does. A spec that passes in the full run but fails in its shard or alone
depends on what an earlier spec left behind: make it set up its own data.

**The full regression on the dev machine** is no longer a required step; CI's run on `main` replaces it. It remains for
reproducing CI and for a release rehearsal: every module, every suite and every image, plus, while some flag is at
preview (`node scripts/preview-flags.mjs` names them), **the Preview pass: the end-to-end and cross-app suites once more
with every flag at preview switched on** (`TEST_PREVIEW_FEATURES=1`; [feature flags](../../../docs/architecture/feature-flags.md)), and
everything above: every build, the dependency rules, the workflows' lint, the guide's comparison and the migration
check always; the upgrade test still only when what it proves changed. With these it proves every check CI makes that
a dev machine can make; what only GitHub can do (signing, publishing, the contributor agreement) has its scripts' tests
run instead.

## Sharing the machine

Where other work runs on the same machine, give each command its turn through whatever queue or lock the machine has,
and say how big it is:

| Size | Commands | Beside it |
|---|---|---|
| **Small** | A few files' unit tests, one module's typecheck or build (not hq's), the relay's and the command-line client's suites | Anything |
| **Medium** | hq's typecheck, a Wasp compile or an hq build, a whole unit suite, hq's integration suite (below), a screen's specs on a stack of their own, the cross-app suite, the migration check | Small and medium ones; two workers each (`VITEST_MAX_WORKERS=2`, `E2E_WORKERS=2`) |
| **Large** | The site's integration suite, image builds, the install, upgrade and container tests, a regression run as one job, anything that measures speed | Small ones only |

hq's integration suite shares the machine with a database of its own and two workers, since its script asks for four:
`TEST_DB_NAME=<your work>_test TEST_DB_WORKERS=2 npm run test:integration`.

A large job never contains a build or a download that could take its turn before it as a small or medium one: install
packages, pull images and compile first. Large steps share a job only when they share a slow setup; the others
are jobs of their own, each asked for once the one before has ended, so that others get a turn in between. So a full
regression is several jobs, each with a `REGRESSION_QUEUE` for its own size, then one result:

```bash
LOGS=<a new folder outside the checkout>
run() { node scripts/regression/run.mjs --full --mode shared --workers 2 --logs "$LOGS/$1" --only "$@"; }
run prepare                # the builds the others run from; stop here if it fails
run units --no-prepare     # then integration, docker and stacks the same way, one after another
node scripts/regression/join.mjs "$LOGS"/{prepare,units,integration,docker,stacks}
```

`--mode shared` runs one step at a time and never waits for idle processors. The join fails when a step of the full plan
did not run or files changed since the first of them. To run a failed step again, give it a new folder
(`--only <step>`) and name that folder too: it replaces the failure, and the result says so. After `images` runs again,
so must the steps that test them, so run the `docker` group again whole. When you ask for the upgrade test with
`--upgrade-test`, give it to the `docker` run and to the join. Never compile or build in a worktree while its tests run.

## Running a regression: `scripts/regression/run.mjs`

Both regressions run from one committed runner, never a copied script:

```bash
node scripts/regression/run.mjs                    # the regression for what the change from main reaches
node scripts/regression/run.mjs --affected <base>  # … from another commit
node scripts/regression/run.mjs --full             # the full regression
```

- **A log per step, a line per step**: `<logs>/<step>.log`, and `<logs>/summary.txt` with each step's result, counts and
  duration as it finishes (`summary.json` holds the whole record; `--logs <folder>` chooses where, else a new folder
  under the system's temporary folder). `--dry-run` lists the steps; `--only units,integration` runs some groups, `--only e2e` one step; `--help` lists
  the options.
- **Every failed test is rerun alone once** and reported as *fails alone* or *passes alone*: a test that passes alone
  failed under load, and is reported, not hidden. A browser test whose file runs in order (`mode: 'serial'`) cannot run
  alone, so its whole file runs again and the verdict is that test's own: *passes*, *fails* or *did not run with its
  file* (skipped behind an earlier failure). A rerun runs once, with no retry. The cross-app suite's files build on each other, so it runs once more
  whole instead. A step that ends with no test report (a crash) runs once more whole, alone, at the end of the run.
- **Two modes.** `--mode close-out` is for a unit's close-out, with nothing else heavy on the machine. It claims the
  machine's one heavy lock (a folder, `HEAVY_LOCK`, else `/tmp/machine-heavy.lock`, holding `pid`, `repo`, `what` and
  `since`) for the whole run — waiting, and saying who holds it, while another process does — marks the claim `whole`,
  and refuses to start while another test run (vitest, playwright) or a Wasp compile or build runs outside it (waiting
  up to five minutes for one that is ending). After the builds, its steps start longest first (by the durations the
  checkout's last close-out run kept, else a committed table); the next one starts only while the 1-minute load is under
  the processor count (a one-slot step up to one and a half times it), free memory is at least 25% and swap is not
  growing, and its slots fit in the budget (the processor count, `--slots`; a budget some step can never fit in is
  refused before anything starts). A step's slots are weighed by the
  processors it was measured using in the last run (kept in `node_modules/.cache/regression/cores.json`). A Vitest or
  Playwright step gets the free slots as workers when it starts, up to its most (hq integration 8, each with a test
  database of its own). The Docker steps run one after another. Beside it, light commands (their files'
  tests, one typecheck) may run: the run keeps one slot for them and offers more, up to `--light-max` (4), only of what
  its own ready steps cannot use, and none under 30% free memory; it publishes the number as `light-allowed` in the
  lock folder. `--dry-run` prints the order and each step's slots. Started under a holder that exported
  `HEAVY_LOCK_HELD` with the lock's path, it runs inside that claim; its own steps get `HEAVY_LOCK_HELD` in turn.
  `--mode shared` is for when lanes or other work share the machine:
  the groups one after another, each step claiming the lock in turn, one Vitest and one Playwright worker.
- **A machine with a queue of its own** sets `REGRESSION_QUEUE` to the command that starts a large job there, such as
  `my-queue run --` (words split at spaces, no quoting). The runner then starts itself again through it, in either mode,
  as one job: don't wrap it yourself. Inside, it takes no lock and doesn't look for other test runs, since the queue
  keeps those away. Stopping the runner stops the job, and it ends with the job's exit code.
- **The machine is protected in either mode**: each step waits while free memory is under 25% (`--min-free-memory`) or
  swap grew since the last reading, and when free memory falls under 10% the run stops its own steps, says which did
  not run, and fails. Free memory is what is available, not what the machine has: an installation running beside it
  leaves far less than the machine's total.
- **The run has a database server of its own**: a throwaway PostgreSQL container (`regression-test-db-<pid>`, on a
  free localhost port), set up for tests (no flushing to disk, more buffer memory, 300 connections), started after the
  builds and removed when the run ends; one a killed run left is removed by the next. Every suite's test databases go
  to it through `TEST_DB_SERVER_URL`, which hq's and site's `with-test-db.mjs`, the cross-app harness and the stacks
  read before the development address in `.env.server` (a `DATABASE_URL` in the environment, as CI sets, still wins).
  On the shared development server the suites waited on each other.
- **Each cross-app and end-to-end run has its own**: free ports, test databases named for the run and dropped after it,
  and, for the end-to-end suite, a stack of its own (hq from its build, a site paired with it and hq's relay), seeded for
  its flag setting. So the runs overlap, never touch the development servers or databases, and the Preview pass leaves
  nothing switched on. hq runs from one build (`scripts/regression/hq-built.mjs --build`, made once before the
  groups start), since two `wasp start` in one checkout restart each other.
- **A stopped run leaves no container behind**: host's and the site's container suites and the cross-app suite each run
  beside a small process of their own (`scripts/test-containers/`), which removes the containers and networks that run
  made, and only those, however it ended, killed outright included. Volumes and images stay. A test that starts a
  container calls `docker` through `PATH`, or takes its name from `testNamespace` (host), so that the process knows it.
- **It starts with the repository's reminders**: a line when the monthly dependency updates or a security alert are
  due (`scripts/deps/due.mjs` and `security.mjs`, `--line`); a reminder never fails or holds up the run. Then it says
  whether the upgrade test runs, and why.
- **The settings CI gives are the scripts' own**: Wasp's telemetry off for every step, hq's larger Node heap for its
  type check and compile (`hq/scripts/install.sh` sets it too), and the robots bundle's token for the image builds
  (`scripts/images/start-test-all.sh`: `GH_TOKEN`, else `gh auth token`).
- **Environment per step**: no step inherits `SECRETS_MASTER_KEY`, `TEST_PREVIEW_FEATURES`, `DEV_FEATURES` or a run's own settings from
  your shell; hq's integration step is given a key of its own, and the end-to-end runs `E2E_REQUIRE_SEEDED=1`, so a
  spec missing its seed fails instead of skipping.

CI's *Checks* select by the same map; a release build proves the images it publishes.

## Tests that call a real model

**They run on the baseline: a low-cost, capable model** — the kind a cost-conscious organisation would choose for
everyday agent work; today DeepSeek Flash, or another model of its class. Not the cheapest available: a model too weak
to do the work is no baseline.

- Agent instructions and tool descriptions are written for the baseline, and a check is met when it passes there.
- A large model (Sonnet, Opus) is used only to diagnose a failure on the baseline. An instruction that fails there too
  is unclear; one that passes there asks for more reasoning than the baseline has. Either way the fix is aimed at the
  baseline.
- Nothing calls a large model by default, and a run of several models or many repeats states its expected cost first.

The lead's model checks: [`hq/src/conversations/__modelchecks__/`](../../../hq/src/conversations/__modelchecks__/README.md).
