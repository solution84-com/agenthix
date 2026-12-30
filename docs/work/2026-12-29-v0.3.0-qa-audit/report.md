---
name: Audit report — v0.3.0
scope: story + scenario · accuracy + coverage + regression · accuracy on what changed since v0.2.1 (every module), coverage on every module
branch: release/v0.3.0
started: 2026-12-29
updated: 2026-12-30
label: v0.3.0
runs:
  run-01: 2026-12-29 17:27
verdict: accepted with conditions
---

# Audit report — 2026-12-29-v0.3.0

## Summary

This is the QA audit required before v0.3.0. It began on `main` at f3006f52c and goes on, with the fixes it led to, on
`release/v0.3.0`. Seven reviewers who had built none of it read about 180 criteria and scenarios against the code: those
added or changed since v0.2.1.

**Nothing critical was found.** Two findings are high and 22 are medium. Both high ones are older than this release and are
fixed: an erased site could not be brought back within its 30 days, though the product promises it (F-001), and F-038.

**What was decided.** Every high finding and all but two of the medium ones are fixed in v0.3.0. F-016 is deferred as a
choice about the product, and F-015 because it is not proven to happen. Fresh reviewers who had fixed none of it then read
the fixes, and what they found is fixed too, or listed here as left.

**After this audit's runs, the first real release build found one more fault** (F-067): a published 0.3 could not have been
installed on Linux. Images built on a dev machine skip that step, so no run here could show it. The release was stopped
before it published anything, and the fix was proved on a trial version, 0.3.0-rc.1, installed from its published images.

**What the trial version passed**, on 30 December, with published images only: the install guide followed on a plain
Ubuntu 24.04; a new install in K3s, with a second machine added, lost and taken out, backups, restores and an
uninstall; the upgrade from the published v0.2.1 and its restore into K3s, on arm64 and amd64; and an agent's work on a
Computer, on arm64 and amd64. **The published v0.3.0 is the same code.** An installation of two machines was upgraded to it
from the trial version, with its data, and the second machine followed by itself.

**New images, and the move from Docker to K3s, pass** on the code of 29 December, before the changes these tests led to: hq, the site, the host service and the Fleet Console were
built and start-tested, and an installation in Docker was exported and restored on a new Linux machine, where its agent
worked on its project again. Both were virtual machines; the first is a Linux machine set up as Docker on a Mac is, not
Docker Desktop itself. **HQ's whole database suite** (5732 pass, 7 skipped by their own rule) **and the host's container
tests** (54, none skipped) **pass** on the same commit, with no file changed while they ran.
**The site's container tests pass** on Linux on that code (170, none skipped); the commits between change tests only. The
first run of them failed one test, F-060.

The runs above were made before the branch's commits were folded by theme. The folded branch holds the same files, but for the
changelog, the corrections below and one test's title.

**The tests on two machines pass** on the files of f4a4f92ef (run before its commits were folded), all four on one set of images: a second machine added, lost and taken out, with
everything downloaded fresh; the first machine lost with its disk; an upgrade from an older K3s; and the isolation suite (224
pass, 2 skipped by their own rule). They first found F-061 to F-065, and a fresh review of those fixes found F-066 and the rest
of F-061, F-063 and F-064. The machines were virtual. The cross-app suite (106) and the site's unit tests (3939) pass on the same
commit. The move from Docker to a new Linux machine passed once more on those images. HQ's database suite and the host's and the site's container tests ran before the changes these tests led to, which
change the host service's cluster steps, the order in which a site starts, one dialog, the guide, and tests.

**What isn't proven:**
- An upgrade that fails and goes back by itself, on published images. It is proven on images built here.
- An upgrade to a newer K3s, on published images. The same.
- Docker Desktop itself as the machine moved from.
- Large real amounts of data, and HTTPS between machines.
- Why one agent's connection dropped once in the tests of the unit. It was not seen again.

Differences from the usual way: accuracy covers what changed since v0.2.1 and not the rest, and the reviewers had one
brief for this release in place of the domain template. The QA model is at the template's version.

## Runs

| Run | Scratch | Datetime | Purpose | Findings | Outcome |
|---|---|---|---|---|---|
| run-01 | `execution/runs/2026-12-29-run-01/` | 2026-12-29 17:27 | The audit before v0.3.0 | F-001 – F-067 | 0 critical, 2 high, 22 medium, 42 low. F-067, high, was found by the release build after the run |

## Measurements

| Run | typecheck | unit | integ | e2e | cov (lines) | story cov | scenario cite | findings | accuracy verdict |
|---|---|---|---|---|---|---|---|---|---|
| v0.2.1 (recounted from its tag) | — | — | — | — | — | 1704 / 1749 (45 uncovered) | 1970 / 2205 (235 uncited) | — | — |
| run-01, `main` | passed in CI | passed in CI | passed in CI | passed in CI (hq, cross-app) | unavailable | 1768 / 1815 (47 uncovered) | 2085 / 2275 (190 uncited) | 58 | below |
| run-01, with the fixes and the drafted corrections | every module passes | every module passes: hq 14067, site 3939, host 1813, core 1589, ui 659, console-web 550, console 494 | passes in CI on the pushed branch; hq 5732 pass here | passes in CI on the pushed branch; cross-app 106 pass here | unavailable | 1767 / 1812 (45 uncovered) | 2096 / 2279 (183 uncited) | 66 | below |

All rows were counted with the same script. No criterion or scenario added since v0.2.1 is without its scenario or test.

Scenarios cited, by module, with the drafted corrections: hq 1479 / 1626, site 172 / 184, host 158 / 165, core 113 / 114, console 52 / 52, console-web
44 / 44, ui 41 / 57, relay 29 / 29, cli 8 / 8.

Accuracy, as accurate / accurate with an exception / misstated: host 20 / 7 / 8; site 12 / 3 / 2; Computers and
environments 22 / 8 / 0; console 21 / 9 / 1; Home and questions 39 / 7 / 1; hq, first part 14 / 6 / 8; hq, second part, and
ui 19 / 11 / 5.

## Findings & decisions

*Fixed* names the commit on `release/v0.3.0`. Each finding fixed has a test that covers it, though not every guard inside a fix has its own. "Older" means v0.2.1 has it too.

### host

| ID | Run | Source | Type | Severity | Finding | Recommendation | Decision | Route |
|----|-----|--------|------|----------|---------|----------------|----------|-------|
| F-001 | run-01 | scenario-accuracy | code defect | high | An erased site can't be brought back within its 30 days: `site restore` refuses its own backup. Older | fix now | fix now | fixed in 6177954a1 |
| F-002 | run-01 | scenario-accuracy | code defect | medium | Restoring a lost site, cut short, leaves half a site that counts as a whole one | fix now | fix now | fixed in 6177954a1 |
| F-003 | run-01 | scenario-accuracy | code defect | medium | On a site of several machines, the nightly backup and an export leave out the other machines' projects and don't say so | fix now | fix now | fixed in 6177954a1: both name whose files they lack. The Fleet Console's own export still doesn't: F-058 |
| F-004 | run-01 | scenario-accuracy | code defect | medium | A further machine whose K3s upgrade is cut short may stay off | fix now | fix now | fixed in f0340c251 |
| F-005 | run-01 | scenario-accuracy | code defect | medium | A site's machines can be changed while an upgrade or a restore has the site locked | fix now | fix now | fixed in f0340c251 |
| F-006 | run-01 | scenario-accuracy | code defect | low | A refused hourly restore doesn't clear away what it had prepared | fix now | fix now | fixed in 6177954a1 |
| F-007 | run-01 | scenario-accuracy | code defect | low | An erase cut short while it puts backups in the bin leaves them in no list. Older | fix now | fix now | fixed in 6177954a1 |
| F-008 | run-01 | scenario-accuracy | code defect | low | Leaving a site doesn't notice that K3s could not be uninstalled | fix now | fix now | fixed in f0340c251 |
| F-009 | run-01 | scenario-accuracy | code defect | medium | A site or an HQ that has other machines could be moved without them | fix now | fix now | fixed in f0340c251 |
| F-010 | run-01 | scenario-accuracy | code defect | low | Restoring a lost machine's projects is forgotten when the host service restarts; the person starts it again | defer | defer | the maintainers' planned work |
| F-011 | run-01 | scenario-accuracy | code defect | low | A change called off says all is as it was, though a part may not have started again | defer | defer | the maintainers' planned work |
| F-012 | run-01 | fix review | code defect | low | Restoring a lost site, cut in the seconds after HQ renews its credential, needs a new code; and one removal that was made still says nothing was changed | defer | defer | the maintainers' planned work |

### site

| ID | Run | Source | Type | Severity | Finding | Recommendation | Decision | Route |
|----|-----|--------|------|----------|---------|----------------|----------|-------|
| F-013 | run-01 | scenario-accuracy | code defect | medium | Deleting a workspace kept on a further machine leaves its files there | fix now | fix now | fixed in 7675a9c54 |
| F-014 | run-01 | scenario-accuracy | code defect | medium | A run that goes on in a new container loses the artefacts it was making | fix now | fix now | fixed in 7675a9c54 |
| F-015 | run-01 | scenario-accuracy | code defect | medium | One Claude subscription used on two machines' projects at once may stop being kept in step. Suspected: it depends on whether the provider retires the earlier token | defer | defer | the maintainers' planned work |
| F-017 | run-01 | scenario-accuracy | contract defect | medium | The contract's words about an agent's network didn't match the code | fix now: the words | fix now | fixed in 4fd1a53e3 |
| F-060 | run-01 | regression | test defect | low | The test that no tool call runs without the site's allow read the calls by their place in OpenCode's list, and stopped when the list came in another order. It now finds each call by its id. Likely cause, not proven: the list follows the clock, and the test machine's clock was seen to go back about 0.12 s each minute. Each refused call was refused in every run, and in the six runs since the change none wrote a file | fix now | fix now | fixed in 7675a9c54 |
| F-018 | run-01 | scenario-accuracy | code defect | low | A run that ends in the second or two its line is down stays Running until the next connection | defer | defer | the maintainers' planned work |
| F-019 | run-01 | scenario-accuracy | code defect | low | A run going on for a project restored onto another machine may end with internal words. Suspected | defer | defer | the maintainers' planned work |

### console

| ID | Run | Source | Type | Severity | Finding | Recommendation | Decision | Route |
|----|-----|--------|------|----------|---------|----------------|----------|-------|
| F-016 | run-01 | scenario-accuracy | behaviour to decide | medium | A site whose first machine is gone for good can't be removed from the Fleet Console; the only way on is restoring it onto a new machine | defer: allow it, confirmed by name | defer | the maintainers' planned work |
| F-020 | run-01 | scenario-accuracy | code defect | medium | A site can be moved while a machine joins it | fix now | fix now | fixed in dca7ec24c |
| F-021 | run-01 | scenario-accuracy | code defect | low | A rename whose answer was lost can be applied and never told | fix now | fix now | fixed in dca7ec24c |
| F-022 | run-01 | scenario-accuracy | code defect | low | A restored Fleet Console may carry on a removal called off since its backup, if the first machine's host service restarted too | defer: a repair needs a mark kept by the host service | defer | the maintainers' planned work |
| F-023 | run-01 | scenario-accuracy | code defect | low | The general command route takes steps that have checked routes of their own | fix now | fix now | fixed in dca7ec24c |
| F-024 | run-01 | scenario-accuracy | code defect | low | *Add a site* can be confirmed over a machine that is one of a site's | fix now | fix now | fixed in dca7ec24c |
| F-025 | run-01 | scenario-coverage | test gap | low | Two cited tests don't carry their scenario's id | fix now | fix now | fixed in dca7ec24c |

### hq

| ID | Run | Source | Type | Severity | Finding | Recommendation | Decision | Route |
|----|-----|--------|------|----------|---------|----------------|----------|-------|
| F-026 | run-01 | scenario-accuracy | code defect | medium | A task that waits for a Computer stops for good, and nobody is told, when that Computer ends first | fix now | fix now | fixed in ef56c8a91 |
| F-027 | run-01 | scenario-accuracy | code defect | medium | On a restored HQ, erasing a person leaves their projects' Computers running | fix now | fix now | fixed in ef56c8a91. One rare case is left: F-055 |
| F-028 | run-01 | scenario-accuracy | code defect | low | A task says it is carrying on when it may not; a Computer released without its work doesn't say so; one can go without the ten-minute warning; those of a revoked site stay Running | fix now | fix now | fixed in ef56c8a91 |
| F-029 | run-01 | scenario-accuracy | code defect | low | An environment can be deleted while a Computer holds its values, or while a secret is added to it | fix now | fix now | fixed in ef56c8a91 |
| F-030 | run-01 | scenario-accuracy | code defect | medium | An agent's change replaces newer *Working with you* words of the person's | fix now | fix now | fixed in c8f142061 |
| F-031 | run-01 | scenario-accuracy | code defect | medium | A finished task runs again when its old question is answered | fix now | fix now | fixed in 4122f1e49 |
| F-032 | run-01 | scenario-accuracy | code defect | medium | A revoked connection leaves its questions open | fix now | fix now | fixed in 4122f1e49 |
| F-033 | run-01 | scenario-accuracy | code defect | low | A question outlives its task; an answer can be recorded for somebody else; a task can wait for an answer already given | fix now | fix now | fixed in 4122f1e49 |
| F-034 | run-01 | scenario-accuracy | code defect | low | A model changed through a connection isn't in Activity (older), and *Change tasks* doesn't say all it covers | fix now | fix now | fixed in c8f142061 |
| F-035 | run-01 | scenario-accuracy | code defect | medium | Another person's personal project is told to a fleet admin by its name | fix now | fix now | fixed in c8f142061 |
| F-036 | run-01 | scenario-accuracy | code defect | medium | A scheduled start that did not happen is told as no longer waiting | fix now | fix now | fixed in 4122f1e49 |
| F-037 | run-01 | scenario-accuracy | code defect | low | Why a task waits names only an admin as able to change its owner; a task whose site is away is listed twice; HQ's start time is shown as its build | fix now | fix now | fixed in 4122f1e49 |
| F-038 | run-01 | reported during the audit | code defect | high | In a shared conversation, a message sent again, and some lines and cards hq writes, didn't keep to the part of the conversation they belong to. Older | fix now | fix now | fixed in a216aa7d5 |
| F-039 | run-01 | scenario-accuracy | code defect | low | New task leaves out sprints and custom fields when their read fails | fix now | fix now | fixed in c8f142061. Three smaller reads of the same shape: F-056 |
| F-040 | run-01 | scenario-accuracy | code defect | low | A run in which one agent answers another isn't recorded when HQ can't set it up | defer | defer | the maintainers' planned work |
| F-041 | run-01 | scenario-accuracy | code defect | low | A run for a person with no time zone isn't given their *Working with you* words: it needs a change of the protocol with the site | defer | defer | the maintainers' planned work |
| F-042 | run-01 | scenario-accuracy | code defect | low | Many reviews of proposed skills at once may hold each other up. Suspected | defer | defer | the maintainers' planned work |
| F-043 | run-01 | scenario-accuracy | code defect | low | A demo whose secrets fail to seed is served half seeded after a restart | defer | defer | the maintainers' planned work |

### ui

| ID | Run | Source | Type | Severity | Finding | Recommendation | Decision | Route |
|----|-----|--------|------|----------|---------|----------------|----------|-------|
| F-044 | run-01 | scenario-accuracy | code defect | medium | The count of records shown for a large JSON file can be wrong | fix now | fix now | fixed in c8f142061 |

### The written contract

| ID | Run | Source | Type | Severity | Finding | Recommendation | Decision | Route |
|----|-----|--------|------|----------|---------|----------------|----------|-------|
| F-045 – F-052 | run-01 | story- and scenario-accuracy | contract defect | low | Entries that say something else than the code, one row for each file: hq, site, host, console and ui's scenarios, the stories, the coverage map, and the guide. What each said, says now, and the code that shows it is listed for the review | fix now: ratify the edits as one set | fix now | fixed in 4fd1a53e3 |
| F-053 | run-01 | scenario-accuracy | contract defect | low | SC-420 and SC-421 describe approving a machine in hq, which the Fleet Console does since v0.1.0 | fix now: retire both | fix now | fixed in 23c8b03a5 |
| F-054 | run-01 | scenario-coverage | test gap | low | No test shows SC-1920, the redirect in SC-435, or the icon in SC-2358 | defer: with the older gaps in #299 | defer | the maintainers' planned work |

### Left by the fixes' reviews

| ID | Run | Source | Type | Severity | Finding | Recommendation | Decision | Route |
|----|-----|--------|------|----------|---------|----------------|----------|-------|
| F-055 | run-01 | fix review | code defect | low | An agent that finished its work without the Computer it waited for can be started again, or told late; an erased person's Computer can stay if a restored HQ restarts at that moment | defer | defer | the maintainers' planned work |
| F-056 | run-01 | sweep | code defect | low | Proposals waiting, a place's skills tool and the Git line show nothing when their read fails | defer | defer | the maintainers' planned work |
| F-057 | run-01 | fix review | code defect | low | Kept with the maintainers' own planned work until it is fixed. Older | defer | defer | the maintainers' planned work |
| F-058 | run-01 | sweep | code defect | low | The Fleet Console's own export doesn't name the projects whose files aren't in it | defer | defer | the maintainers' planned work |
| F-059 | run-01 | fix review | code defect | low | Kept with the maintainers' own planned work until it is fixed. Older | defer | defer | the maintainers' planned work |

### Found by the tests on two machines, and by the review of their fixes

| ID | Run | Source | Type | Severity | Finding | Recommendation | Decision | Route |
|----|-----|--------|------|----------|---------|----------------|----------|-------|
| F-061 | run-01 | regression | code defect | medium | When one of a site's last two machines is taken out, copies of the projects' files stay on it, with the encrypted backups beside them. The dialog and the guide said that everything was removed. It keeps them on purpose, since they are the only copy on another machine until it has left. The words are corrected; the product still deletes nothing | fix now: the words | fix now | fixed in 900af615c. Whether it should remove them itself is a decision for later |
| F-062 | run-01 | regression | code defect | medium | A machine could be reported as not added though it had joined: the first machine tried to open the new one's files once, seconds before the cluster's network let it through. Seen once in about seven tries | fix now | fix now | fixed in f0340c251 |
| F-063 | run-01 | regression, fix review | code defect | medium | An agent's run that began within seconds of a site's start could fail, since the agent could not call the site yet. In the cluster the site's address answered 2 to 5 s after it took work (measured in six restarts), and at most 0.3 s after with the fix. And the site connected to hq, which may send work at once, before it listened. The second part is older, and in Docker too | fix now | fix now | fixed in f4a4f92ef |
| F-064 | run-01 | regression, fix review | test defect | low | The two-machine install test had steps that no longer fit the product, waits that depended on the time of the hour, and one check made too early. No check runs it by itself, so nobody noticed | fix now | fix now | fixed in 900af615c |
| F-065 | run-01 | regression | code defect | low | A machine that joins, comes back or doesn't answer just as the hour's backups are taken waits for the next hour's. A project without any backup still has its first at once; one with a backup may go up to about two hours without a new one | defer | defer | the maintainers' planned work |
| F-066 | run-01 | fix review | code defect | low | A failure that waiting can't mend, while a machine joins, is reported only after a minute | defer | defer | the maintainers' planned work |
| F-067 | release build | regression | code defect | high | A published version's install on Linux didn't make the certificate of its signing check, so the install stopped. Images built on a dev machine skip the check | fix now | fix now | fixed in b56e352ab |

Sweeps:
- **A message sent again, or written by hq, that names no part of a shared conversation (F-038).** Every writer of a
  conversation's messages was followed, and what was wrong is fixed.
- **A failed read shown as nothing (F-039).** Three more: F-056.
- **An environment or a record deleted while something is added to it (F-029).** None other found.

## Pre-existing issues

None is closed by this release. *Looked at* means its code was read again on this branch; the others were not, and
nothing the audit saw changes them.

| Item | State | Note |
|---|---|---|
| #299 Contract coverage | Open, smaller | 45 criteria with no scenario, 183 scenarios with no citing test; v0.2.1 counted the same way has 45 and 235 |
| #238 Confirms built by hand | Open | Looked at: the named files are still there |
| #376 An approval card's buttons for those who can't answer | Open | Looked at: the card still asks only whether the viewer may act in the conversation |
| #395 Your space called *Chat* | Open | Looked at: both places still say it |
| #412 A tool request kept as a hidden comment | Open | Looked at |
| #413 Leftovers of joining a project | Open | Looked at: `joinProject` and `isEpicTask` are still there |
| #450 Retention and a shared conversation's files | Open | Looked at: nothing writes the fields yet |
| #459 Today's totals and private projects | Open | Looked at: a product choice |
| #462 The release's container stage and its address range | Open | Looked at: the workflow doesn't set it |
| #463 No scenario for the release's skip check | Open | Looked at |
| #467 A Roadmap filter hides Operational and Ungrouped | Open | Looked at |
| #237, #307, #417, #418, #419, #451 | Unverifiable | Not looked at again |

## Framework gaps raised

None filed yet.

## Exit criteria

| # | Criterion | Status | Notes |
|---|---|---|---|
| 1 | Every in-scope check has run or is accounted for | met | On this machine, in CI on the pushed branch, and in the Release workflow, whose container suites passed on the commit it tagged |
| 2 | Every finding is decided: fix now, defer or ignore | met | 30 December 2026 |
| 3 | Story coverage gaps in scope are decided | met | None is new; the older ones are #299 |
| 4 | Scenario coverage gaps in scope are decided | met | None is new; the older ones are #299 |
| 5 | Decided contract remedies are applied | met | 4fd1a53e3, 23c8b03a5 |

## Outstanding items

All are deferred to the maintainers' planned work.

| F | Description | Severity |
|---|---|---|
| F-010 | Restoring a lost machine's projects is forgotten when the host service restarts; the person starts it again | low |
| F-011 | A change called off says all is as it was, though a part may not have started again | low |
| F-012 | Restoring a lost site, cut in the seconds after HQ renews its credential, needs a new code; and one removal that was made still says nothing was changed | low |
| F-015 | One Claude subscription used on two machines' projects at once may stop being kept in step. Suspected: it depends on whether the provider retires the earlier token | medium |
| F-018 | A run that ends in the second or two its line is down stays Running until the next connection | low |
| F-019 | A run going on for a project restored onto another machine may end with internal words. Suspected | low |
| F-016 | A site whose first machine is gone for good can't be removed from the Fleet Console; the only way on is restoring it onto a new machine | medium |
| F-022 | A restored Fleet Console may carry on a removal called off since its backup, if the first machine's host service restarted too | low |
| F-040 | A run in which one agent answers another isn't recorded when HQ can't set it up | low |
| F-041 | A run for a person with no time zone isn't given their *Working with you* words: it needs a change of the protocol with the site | low |
| F-042 | Many reviews of proposed skills at once may hold each other up. Suspected | low |
| F-043 | A demo whose secrets fail to seed is served half seeded after a restart | low |
| F-054 | No test shows SC-1920, the redirect in SC-435, or the icon in SC-2358 | low |
| F-055 | An agent that finished its work without the Computer it waited for can be started again, or told late; an erased person's Computer can stay if a restored HQ restarts at that moment | low |
| F-056 | Proposals waiting, a place's skills tool and the Git line show nothing when their read fails | low |
| F-058 | The Fleet Console's own export doesn't name the projects whose files aren't in it | low |
| F-065 | A machine that joins, comes back or doesn't answer just as the hour's backups are taken waits for the next hour's. A project without any backup still has its first at once; one with a backup may go up to about two hours without a new one | low |
| F-066 | A failure that waiting can't mend, while a machine joins, is reported only after a minute | low |
| F-057, F-059 | Two older, low findings, described once they are fixed | low |

## Verdict

**[ ] Accepted** — all in-scope exit criteria met.
**[x] Accepted with conditions** — met; outstanding items carried forward knowingly.
**[ ] Not accepted** — one or more not met; run remains open.

Accepted by the owner on 30 December 2026.
