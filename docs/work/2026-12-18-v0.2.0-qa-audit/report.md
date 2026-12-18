---
name: Audit report — v0.2.0 full
scope: core, hq, site (with site/opencode-plugin), host, console, console-web, relay, cli, ui · story + scenario · accuracy + coverage + regression
branch: release/v0.2.0
started: 2026-12-18
updated: 2026-12-18
label: v0.2.0
runs:
  run-01: 2026-12-18 08:30
verdict: accepted with conditions
---

# Audit report — 2026-12-18-v0.2.0

## Summary

This is the full QA audit required before v0.2.0. It ran on `release/v0.2.0` at a4e9d3d54 and gave most weight to what
changed since v0.1.0 (112 commits): planning across projects, the command-line client, spaces and navigation, the
conversations dock, and Manage inside the shell.

**There is no critical finding.** The QA model reserves critical for broken behaviour or a security risk, and neither was
found.

**There is one high finding, F-001.** A 0.1 installation can still be upgraded to 0.2.0 with `agenthix hq upgrade 0.2.0`;
nothing in the code refuses it. Yet 0.2 is declared install-fresh: commit c0dc29019's `BREAKING CHANGE:` footer and the
changelog both say so. What that upgrade does:
- it drops `TaskAttachment` with its rows;
- it leaves stored files in the 0.1 shape, which nothing moves.

This does not break the project's rule. `docs/architecture/versioning.md#stored-data` asks only that a release which
cannot carry data forward say so in the changelog, with what to do, and this one does. F-001 is therefore a proposed
safeguard. It is rated high because a documented command can lose an installation's data. CI's *Upgraded from the newest
release* passes on this path, which proves only that the upgrade completes. Whether F-001 blocks the release is the
owner's call.

Everything else is contract or strategy upkeep:
- **Navigation scenarios.** They were not brought in line with the right rail of 17 Dec (F-002).
- **Task attachments.** SC-042 still describes the removed attachments (F-003).
- **The OpenCode plugin.** Its own pieces have no scenarios (F-006).
- **The strategy's citation grep.** It misses `cli/src` (F-008).

Scenario coverage slipped from 215 uncited scenarios at v0.1.0 to 248. Of the new gaps, 31 are in the navigation range
(SC-2325 to SC-2381), which was largely left untagged. This matches #299 and #171, under Pre-existing issues.

**Remediation order:**
1. The owner decides F-001.
2. Apply the contract edits (F-002 to F-005), and do the tagging debt under #171, so that coverage can be measured
   against a clean baseline again.
3. The plugin's contract (F-006), then the strategy (F-008, F-009).

**How this run was done.** The accuracy pass was **partial**. No subagent tool was available, so it ran inline: targeted
sweeps over what changed since v0.1.0, all of `cli/src`, and the navigation, attachment and upgrade scenarios. It did
not read all 1744 ACs and 2188 scenarios, so that exit criterion is not met.

Regression rests on CI evidence from PR #446, as the caller asked. Only the guide's typecheck was run here, for the one
commit CI has not seen.

The QA model is at 1.0.0, the same as the template. It was not changed.

## Runs

| Run | Scratch | Datetime | Purpose | Findings | Outcome |
|---|---|---|---|---|---|
| run-01 | `execution/runs/run-01/` | 2026-12-18 08:30 | Full audit before v0.2.0, up to the decision session | F-001 – F-009 | Measured and collated, with the backlog reconciled. Accuracy partial |
| run-02 | `execution/runs/run-02/` | 2026-12-18 09:40 | The accuracy pass completed: every scenario and AC added since v0.1.0, by four reviewers in parallel (planning ×2, the shell, spaces) | R2-* (planning-a 9, planning-b 9, shell 16, spaces 43) | 0 critical, 2 high, 25 medium, 50 low. Both highs and every medium code defect fixed on the branch; the contract reconciled; the rest raised as issues |

## Measurements

| Run | typecheck | unit | integ | e2e | cov (lines) | story cov | scenario cite | findings | accuracy verdict |
|---|---|---|---|---|---|---|---|---|---|
| v0.1.0 baseline (recomputed from the v0.1.0 tree) | — | — | — | — | — | 1440 / 1482 (42 uncovered) | 1633 / 1848 (215 uncited) | — | — |
| run-01 | passed in CI on 9a537a412, every module; hq guide at HEAD passed locally | passed in CI | passed in CI (hq 6 shards, site) | passed in CI (hq 4 shards, cross-app); container tiers skipped (#426) | unavailable | 1699 / 1744 (45 uncovered; 5 trace to retired ACs) | 1940 / 2188 (248 uncited: hq 206, site 17, ui 16, host 8, core 1; cli, console, console-web, relay fully cited) | 9: 0 critical, 1 high, 4 medium, 4 low | partial (targeted) |

## Findings & decisions

### host

| ID | Run | Source | Type | Severity | Finding | Recommendation | Decision | Route |
|----|-----|--------|------|----------|---------|----------------|----------|-------|
| F-001 | run-01 | scenario-accuracy | code defect (rule-shaped) | high | `checkUpgrade` (`host/src/upgrades/rules.ts`) refuses an upgrade only when the target is the same version, an older one, newer than HQ, or past the host service's version. Nothing refuses taking a 0.1.x installation to 0.2.0, though 0.2 says "an installation from 0.1 is installed again, not upgraded". Such an upgrade runs `20261126100000_…`, which drops `TaskAttachment` with its rows, and leaves place files in the 0.1 shape. The versioning rule is met by the changelog, so this is a proposed safeguard, not a breach | fix now (owner: decide whether it blocks v0.2.0) | | fix in branch (+test): refuse an upgrade across a release marked "not upgraded", or ask for an explicit acknowledgement |

### hq

| ID | Run | Source | Type | Severity | Finding | Recommendation | Decision | Route |
|----|-----|--------|------|----------|---------|----------------|----------|-------|
| F-002 | run-01 | scenario-accuracy | contract defect | medium | The navigation scenarios were not reconciled with the right rail of 17 Dec. **SC-2375** puts the bell "at the rail's foot", as "a popover, not a panel"; in the code, Notifications float a panel from the right rail (`RightRail.tsx`, SC-2536, SC-014), and SC-2325 says they "keep their own panels". **SC-2342** has the phone menu at "1024 px and narrower"; `useIsMobile` is `< 1024`, and a neighbouring scenario shows the rail from 1024 px. **SC-2373** and **SC-2538** state the phone drawer's foot differently (see #440) | fix now | | apply contract edit |
| F-003 | run-01 | scenario-accuracy | contract defect | medium | **SC-042** describes `TaskAttachment`, which c0dc29019 dropped: an attachment of up to 10 MB, behind a relay link signed after a membership check. Only a comment naming it remains in `taskReads.integration.test.ts`. **SC-1556** (a task's own attachments drawn inline) lost its citing test in the same commit; the behaviour survives in changed form (`taskEmbed.ts` resolves files in the task's own folder) | fix now | | apply contract edit (restate SC-042 against `tasks/<key>/attachments/` or retire it; restate SC-1556 and retag a test); related: #377 |
| F-004 | run-01 | story-coverage | contract defect | low | SC-1436, SC-1439, SC-1440 and SC-1441 fulfil the retired AC-388b, and SC-2313 fulfils the retired AC-516d. AC-011a to AC-011c are not struck under the retired US-011, so they count as uncovered | fix now | | apply contract edit |
| F-005 | run-01 | scenario-coverage | contract defect | low | Tests still cite 26 retired scenarios. Four of those citations are new since v0.1.0: SC-151, SC-1022, SC-1043 and SC-2368. The 26 include SC-1883 (#298) | fix now | | QA remediation (retag or drop) |

### site

| ID | Run | Source | Type | Severity | Finding | Recommendation | Decision | Route |
|----|-----|--------|------|----------|---------|----------------|----------|-------|
| F-006 | run-01 | scenario-accuracy | contract gap | medium | `site/opencode-plugin` has no scenarios and no `@SC` citations, and the strategy does not name it. The shared file tools it builds on are in `scenarios/core.md` (SC-1368 to SC-1374); the plugin's own pieces are not: `apply_patch` parsing and applying, edit matching, the skill tool, and the hooks that ask the harness gate. Its tests exist and run in CI through site's unit run | fix now | | apply contract edit (+ tag existing tests) |
| F-007 | run-01 | scenario-accuracy | convention | low | `AgentEngine.workspaceMounts.test.ts` (633 lines) and `dispatchHandler.test.ts` (549) are over the 500-line limit. Both were already over it at v0.1.0, and no issue tracks them | defer | | new issue |

### QA strategy (`docs/qa/qa-strategy.md`, this repository)

| ID | Run | Source | Type | Severity | Finding | Recommendation | Decision | Route |
|----|-----|--------|------|----------|---------|----------------|----------|-------|
| F-008 | run-01 | scenario-coverage | strategy defect | medium | The citation grep omits `cli/src` and `site/opencode-plugin/src`. Run exactly as written, it reports cli at 0 / 8 cited; with the paths added, all 8 are cited | fix now | | fix in branch |
| F-009 | run-01 | scenario-coverage | strategy defect | low | Parts of the strategy are stale. *Artifact paths* puts the report inside a gitignored `work/<date>-<label>-qa-audit/execution/`, but the skill and `.gitignore` place `report.md` (committed) beside a gitignored `execution/` under `docs/work/<unit>/`. The CI paragraph omits the cli and relay jobs, which do run. The coverage-instrumentation note omits relay and cli. There is no `domains/cli.md`. `stories/hq.md` still carries `verified: 2026-06-19` | fix now | | fix in branch; write `domains/cli.md` at cli's next accuracy pass |

core, console, console-web, relay, ui and cli have no findings of their own. cli's one finding, F-008, is about the
strategy, not its code.

Sweeps in which nothing was found:
- **Authentication on Wasp operations.** All 134 operations added since v0.1.0 have a guard. Each body was cut at the
  next top-level declaration, and the flagged ones were checked by hand; they guard through a helper.
- **Role and connection-group gates on MCP tools.** Every tool added since v0.1.0 has one (`create_space`, the
  organisation task-type tools, `set_project_products`, `start_sprint`, `get_roadmap`, `list_spaces`).
- **Space admin versus organisation admin.** The split holds.
- **`SITE_METHOD_SINCE`.** It lists the six site methods added since v0.1.0.
- **`postMessage` listeners.** All five check both source and origin.
- **Upload size.** The new upload endpoint is capped.
- **Colours.** No new hex colours.
- **Flags.** All six are at `development`, so no Preview pass applies.
- **The client against its scenarios.** All of `cli/src` was read against SC-2493 to SC-2503: HTTPS only, the token never
  printed and not taken from the command line, terminal escapes removed, exit codes 0 to 5, and redirects not followed.

## Pre-existing issues

| Item | State | Note |
|---|---|---|
| [#299](https://github.com/solution84-com/agenthix/issues/299) Contract coverage: 217 uncited scenarios, 42 ACs with no scenario | Open, escalate | Worse: 248 uncited scenarios (36 newly uncited, 3 newly cited) and 45 ACs with no scenario (AC-222f, AC-329b and AC-450f are new). The itemised lists are in `execution/runs/run-01/*/scenario-coverage.md` and `hq/story-coverage.md` |
| [#171](https://github.com/solution84-com/agenthix/issues/171) Tag tests with the new scenario ids | Open, escalate | 31 scenarios in SC-2325 to SC-2381 have no tag, though tests exist for many. SC-568 is tested in `roadmapTimeline.test.tsx` but untagged. SC-2466 and SC-2519 are proved by the migration check, a shell script that carries no tag |
| [#307](https://github.com/solution84-com/agenthix/issues/307) Nothing checks the contract's own shape | Open | F-004 is the kind of defect such a check would catch |
| [#298](https://github.com/solution84-com/agenthix/issues/298) The retired "site too old" refusal | Open | The `'upgrade'` reason is still in `openFile.ts` and `fileFacts.ts`, and three tests still cite SC-1883 |
| [#172](https://github.com/solution84-com/agenthix/issues/172) Scenarios naming removed boards or Run all | Open (not checked) | The eight scenarios were not re-read this run |
| [#286](https://github.com/solution84-com/agenthix/issues/286) Run the migration check in CI | Resolved | `scripts/affected.mjs` routes `hq/migrations`, `site/migrations` and `scripts/migration-check` to the `migration-check` job, and *Migrations keep every row* passed on PR #446. A candidate to close as completed |
| [#359](https://github.com/solution84-com/agenthix/issues/359) No test notices a method missing from `SITE_METHOD_SINCE` | Open | Swept by hand: no method is missing today |
| [#440](https://github.com/solution84-com/agenthix/issues/440) 768–1023 px shows you, Manage, Notifications and Runs twice | Open | Bound up with F-002 (SC-2373 against SC-2538) |
| [#377](https://github.com/solution84-com/agenthix/issues/377) `attach_file` and `get_task` describe references by a path that no longer exists | Open | Related to F-003 |
| [#247](https://github.com/solution84-com/agenthix/issues/247) Split `ConversationThread.test.tsx` | Open | Worse: it grew from 655 to 691 lines since v0.1.0 |
| [#426](https://github.com/solution84-com/agenthix/issues/426), [#305](https://github.com/solution84-com/agenthix/issues/305), [#447](https://github.com/solution84-com/agenthix/issues/447) Container tiers | Open | The host and site container tiers ran nowhere for this release |
| [#262](https://github.com/solution84-com/agenthix/issues/262) hq's typecheck does not cover the e2e specs | Unverifiable | Only the guide's typecheck ran this run |

## Framework gaps raised

None was filed: the caller ruled out creating issues. The lead should file two with the owners of the QA framework:
- **No subagent tool.** The skill's accuracy pass assumes one. Without it, an inline pass over a module this size can
  only be targeted, and the skill has no rule for recording a partial pass. The default taken here: state it as partial
  in the Summary and mark that exit criterion not met.
- **Where the report lives.** The skill commits `report.md` while this repository's strategy says the report is
  gitignored. F-009 covers the strategy's side; the skill wins.

## Exit criteria

| # | Criterion | Status | Notes |
|---|---|---|---|
| 1 | Every in-scope check has run or is accounted for | not met | Coverage and regression are met (CI evidence, the guide typecheck at HEAD, container tiers skipped under #426). The accuracy pass was partial: targeted sweeps, not every AC and scenario |
| 2 | Every finding is decided: fix now, defer or ignore | not met | The decision session is pending |
| 3 | Story coverage gaps in scope are decided | not met | Pending, under #299 |
| 4 | Scenario coverage gaps in scope are decided | not met | Pending, under #299 and #171 |
| 5 | Decided contract remedies are applied | not met | Pending |

## Outstanding items

| F | Description | Severity | Decision |
|---|---|---|---|
| F-001 | A 0.1 → 0.2 upgrade is not refused though 0.2 is install-fresh | high | for the owner, as a release question |
| F-002 to F-009 | Contract, strategy and convention items, as above | medium / low | |
| — | #286 to close as resolved | — | |
| — | A full accuracy pass over SC-2198 to SC-2538 and the ACs added since v0.1.0, with subagents | — | |

## Verdict

**[ ] Accepted** — all in-scope exit criteria met.
**[x] Accepted with conditions** — met; outstanding items carried forward knowingly.
**[ ] Not accepted** — one or more not met; run remains open.

Decided with the owner on 2026-12-18:
- **F-001** fixed and blocking: an upgrade across a line installed fresh (0.1 → 0.2) is refused in words and never offered (`host/src/upgrades/installFresh.ts`, SC-2546). A 0.1 host service has already switched itself to 0.2 when the refusal speaks; HQ, the site and their data are untouched. CI's upgrade test skips across such a line.
- **The accuracy pass** was completed in run-02, so exit criterion 1 is met.
- **Fixed on the branch** from run-02: an agent could republish or delete another member's Share snapshot (high); the phone's back gesture didn't step through the drawer (high); the admin gate missed a differently-cased address; a plain product delete could strip what named it; Share's check outside the conversation lock; refusals that didn't name the Planner role; races in task, milestone and product changes; a refused `create_task` flashing a task; unchecked product names and states.
- **Owner's decisions:** the hold on words a member hasn't read covers labels, milestone names, and a task moved onto a milestone or under a parent written by someone who can't see its work; naming nobody makes `create_space`'s caller the space's admin, and New space starts with its maker chosen.
- **F-002 to F-006, F-008, F-009** and every run-02 contract item applied. **F-007** is #448. **#286** closed as completed.
- **Carried forward knowingly:** #440 (the doubled controls at 768–1023 px), #171 and #299 (17 untagged navigation scenarios, coverage debt), #447 (container suites at release, blocking), and run-02's remaining low items, each raised as its own issue.
