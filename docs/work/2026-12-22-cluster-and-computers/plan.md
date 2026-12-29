---
created: 2026-12-22
description: How a Site on several machines, Computers and backups are built, phase by phase, from the unit's spec.
---

# Implementation Plan · A Site on several machines, Computers and backups

**Status:** Approved by the owner on 22 December 2026.

## Goal

Build the unit's [spec](spec.md): a Site that runs on K3s across one or more Linux machines, Shared Computers in its pool, hourly backups kept on another machine, and a Mac that stays on Docker. It ships as 0.3.

**In scope:**
- everything in the spec and its part files
- the decision records the spec lists
- the architecture, concepts, user guide and QA stories the work changes

**Out of scope:** the spec's *Not in this unit*, each for the reason given there.

## Approach

**One unit, because the parts can't ship apart.** Computers are placed by the multi-machine Site, a Site whose machine can be lost needs its backups on another machine, and what a Mac runs changes with them.

**Isolation first, as a gate.** Phase 1 proves every guarantee in [proving isolation](spec/isolation.md) on K3s, using the spike's setup. If one can't be met, the owner decides whether K3s stays before phase 2 starts.

**One machine before many.** Phase 2 moves the Site onto a K3s cluster of one machine. That is the largest rewrite: the Docker command line gives way to the Kubernetes API. Everything after it builds on a Site that already works on K3s.

**Machines to prove it on.**
- Phases 1 to 7 and 11 are proved on Linux VMs on a maintainer's Mac, with KubeVirt nested as in the spike.
- Phase 8 needs real Linux machines with KVM before the release: two machines, for a disk that survives a restart, the Computer's network policy and scheduling across machines.
- Phase 4's speed figures and phase 13 need real machines too.
- Buying or renting them is the owner's decision. It's needed by phase 8 at the latest.

**Beside other work** (the owner, 22 Dec 2026):
- The unit's branch is cut from `main` after the work in progress on tests and speed lands.
- Other work keeps landing on `main`, except anything that touches the areas this unit owns (below), which waits.
- The unit's branch is rebased onto `main` after each landing. If a rebase becomes painful, other landings stop until this unit is on `main`.

**Areas this unit owns while it runs:**
- `site/` (all of it)
- `host/`
- `console/` and `console-web/`
- `core/` (protocol and ports)
- the installer and `scripts/install-test/`
- `tests/cross-app/`
- `front-door/`

In `hq/`:
- `src/sites/`, `src/fleet/`, `src/livePreviews/` and `src/relays/`
- `src/agents/` (dispatch and Site resolution)
- `src/storage/` (owner site and locations)
- `src/runs/` (waiting states)
- `src/admin/` and `src/org/` (where work runs, settings)
- the notification panel's persistent notices

In the guide: `running-agenthix/`, `getting-started/install.md`, and `projects/live-previews.md`.

**How the work is carried out:**
- **One branch, one pull request.** The unit's branch is cut from `main`. The spec, this plan and the boards are its first commit. Around 35 commits follow, in 13 phases. Phases 1 and 2 may change how many.
- **Records first.** The lead drafts the decision records in phase 1, beside the isolation proof. The owner approves them before phase 2.
- **Lanes:** each phase runs as lanes, with one purpose, one agent and one worktree each. The lead merges. Each lane runs its own tests and the typecheck of the modules it touched.
- **At the end of every phase:**
  - the lead runs the integration and cross-app suites on a maintainer's machine, because GitHub's checks see the work only when the pull request opens;
  - the lead regroups the phase into a few ordered commits, with fixes folded in;
  - the owner reviews the phase's commits.
- **Phase 1 is a gate.** Nothing else starts until it passes. After that, the next phase may start while the owner reviews the last one.
- **Rebasing:** after each landing on `main`, a backup branch is made, then the unit's branch is rebased.
- **The owner walks** phases 3, 8, 9 and 10.

**At the close:**
- the full regression;
- the screenshot walkthrough on the final images;
- QA stories written and tests tagged;
- the owner's review of the final history;
- then the pull request into `main`, merged only with the owner's say.

## Decision records

| | Records |
|---|---|
| **Depends on** | ADR-0042, ADR-0056, ADR-0066, ADR-0074, ADR-0107, ADR-0112, ADR-0115, ADR-0117, ADR-0119, ADR-0153, ADR-0167, ADR-0169, ADR-0173, ADR-0199. All Accepted |
| **Implements** | The six records in [the spec's list](spec.md#decisions), drafted in phase 1 as Accepted. Record 4 was completed in phase 8 with where the agent of a Computer runs |
| **Amends** | ADR-0086 and ADR-0108 (record 1), ADR-0066 (record 2's mechanism), ADR-0074 and ADR-0199 (record 3), ADR-0112 and ADR-0119 (record 6) |
| **Revisits** | ADR-0154: one relay per Site on its first machine |

## Key decisions

| Decision | Why |
|---|---|
| K3s schedules a Site's machines | We don't own scheduling code. Every node is Linux |
| A Site of one machine is a K3s cluster of one | One way to run work and one Computer backend, not two |
| Overflow runs work on the project's own files, mounted from its home machine, not on a copy (ADR-0242, its new wording approved by the owner on 23 December 2026) | The spike's lost commits came from two writers on one tree, which the Site now refuses. A trial with one writer lost none, through a stop of the files server and a power cut of either machine. Mounting is slower while a run works, but it brings installed packages along, leaves nothing to carry home, and lets every kind of work overflow. The figures are in *Deviations* |
| Our signing check stays the admission gate | The community controller can't verify our signatures yet |
| Shared Computers only | Personal and Elevated Computers, setups and the rest are later. This unit is about getting the architecture working |
| Existing permissions for Computers | Permissions and outbound access are a design of their own |
| Any machine can be a project's home, not only the first (ADR-0242, confirmed by the owner on 23 December 2026) | With ten machines and one that holds every file, most runs would work across the network. That machine would also carry every run that changes files other than code |
| The Site works on another machine's files in a separate process, one for each such machine, which can be killed | When a machine loses power, a file call to it hangs, and it can't be cancelled. The Site's program does its file work on four threads. In a trial, three hung calls left local files at 3 ms, and four stopped all local file work for as long as they hung. With the calls in a process of its own, killed after 3 seconds and started again, local file work stayed within 8 ms through a whole power cut |
| No storage add-on (Longhorn, Ceph, LINSTOR) in 0.3 | Their shared folders are NFS too, or need more machines and memory than a small Site has. What they add is files that survive a dead machine, which is worth having later, so 0.3 leaves room for one (4.8) |
| *Against:* our own scheduler on Docker | It would mean owning placement, recovery and draining |
| *Against:* gVisor | It has no Landlock and no Docker inside, which rules it out for Computers |
| *Against:* the container preview as the way to preview on a Mac | Two preview paths, and its security is unreviewed. It becomes the stretch phase |

## Work breakdown

### Phase 1: Prove isolation on K3s, and write the records
**Delivers:**
- every row of [proving isolation](spec/isolation.md) as an automated test that passes on K3s
- the six decision records drafted

**Gate:** the owner reviews the results. If any row fails, the owner decides whether K3s stays.
**Machines:** Linux VMs on a Mac.

- [x] 1.1 A scripted K3s test cluster of two machines, from the spike's setup
- [x] 1.2 Tests I1 to I8 and I10 (I9 comes with phase 4)
- [x] 1.3 Our signing check as an admission webhook
- [x] 1.4 Close the NodePort range or bind it to the private address
- [x] 1.5 Draft records 1 to 6

### Phase 2: The Site contract, on a K3s cluster of one
**Delivers:** the Site split into its two parts. Agent runs as pods through the Kubernetes API on one machine. Capacity and *waiting for room on the Site*. Every existing Site test passes on K3s.
**Starts when:** phase 1's gate is passed and the records are committed.
**Machines:** Linux VMs on a Mac.

- [x] 2.1 The Site's runtime apart from what runs its containers, so a machine's part can be split off
- [x] 2.2 The runtime on the Kubernetes API: create, exec, watch and delete, in place of the Docker command line
- [x] 2.3 The executor and its outbound proxy, branches, sign-in and the model relay on K3s
- [x] 2.4 Finite capacity: measure a run, set the Site's slots, queue the rest
- [x] 2.5 The host service installs K3s and runs the Site on it
- [x] 2.6 Stricter checks before a run starts, with a test, and the Site's old rules they replace deleted
- [x] 2.7 The signing check remembers passed checks across a restart, so a Site with no internet still starts images it has verified. Only the check can write what it remembers

### Phase 3: Adding and removing machines
**Delivers:** cluster section 3, and screens B (machines, add, remove).
**Machines:** two Linux VMs.

- [x] 3.0 Decide what of the Site runs on every machine (moved from 2.1): nothing for now, see Deviations
- [x] 3.1 Joining over WireGuard with the fleet admin's consent. The host firewall from K3s's port list
- [x] 3.2 The kernel and processor-type checks
- [x] 3.3 Each machine's room and KVM reported
- [x] 3.4 Removing a machine that holds no project's files. Moving a machine's projects away first comes with phase 5
- [x] 3.5 The Fleet Console's Dashboard and Site page

### Phase 4: Home machines and overflow runs
**Delivers:** cluster section 4, and test I9.
**Machines:** two Linux VMs; real Linux for the speed figures.

- [x] 4.1 Choosing a home machine
- [x] 4.2 The one-writer record and its refusal
- [x] 4.3 An overflow run works on its project's files over the mount: the same paths on every machine, so Kubernetes places a run with a preference for the home machine. The second copy, its bundles and its way home are taken out
- [x] 4.9 The rules that keep overflow in its place: when a run waits for home, what a machine keeps free for the projects that live there, and what an almost full disk stops. What fleet admins see of it waits for its wireframe
- [x] 4.4 Harness state over NFS 4.2, one export per project, over WireGuard
- [x] 4.6 Every machine serves the folders of the projects it is home to, not only the first
- [x] 4.7 The Site's own work on another machine's files, in a separate process for each such machine:
  - whole operations go to it, not single file calls, and one that doesn't answer in time is killed and started again
  - **a write that was cut off may or may not have landed, so it is never simply repeated.** The new process first reads what is there. If it is the new content, the write is done. If it is what was there before, the write is made again. If it is neither, nothing is written and the failure is reported
  - while the machine doesn't answer, its projects' files are said to be unreachable and every other project's work goes on
  - the test: cut a machine's power during writes, on two machines
- [x] 4.8 Leave room for a storage add-on in a later release. Check the Site's code for each of these, and fix what breaks one:
  - a run is given its folders as Kubernetes volumes, never as a machine's path
  - a project's record never holds a machine's name as part of a path
  - two machines never write the same files at once
  - nothing assumes that the Site's folder is on the system disk
  - no file is renamed from one project into another, or between a project and the Site's own folders
- [x] 4.5 Fix the two places that disagree on a person's owning site, and clear stale placements when the default site's id changes

### Phase 5: A lost machine, and moving a project's home
**Delivers:** cluster sections 5 and 6, and screen C.
**Machines:** two Linux VMs.

- [x] 5.1 A lost machine's runs restarted elsewhere
- [x] 5.2 The project's state when its home is lost, and its notice in hq
- [x] 5.3 Moving a home: copy, short lock, switch
- [x] 5.4 A Site's own name, given by the fleet admin when it is added and changed on its page (cluster section 3; replaces ADR-0120's rule)

### Phase 6: Hourly backups
**Delivers:** the [backups](spec/backups.md) part, and screen E.
**Machines:** two Linux VMs, then one restore drill on the maintainers' own installation.

- [x] 6.1 Hourly incremental sealed backups of each project and the Site's database
- [x] 6.2 Kept on another machine
- [x] 6.3 Restoring a lost machine's projects
- [x] 6.4 Settle what happens to a Computer's pushes made since the last backup: the project alone is backed up at once, see Deviations
- [x] 6.5 Prove 6.1 to 6.4 on two machines: time an hourly pass, lose a machine, restore its projects, and open the first machine's copy with its recovery key

### Phase 7: Files in the browser from every machine
**Delivers:** cluster section 7.
**Machines:** two Linux VMs.

- [x] 7.1 One line per Site to its relay, from its first machine, fed by each project's home machine

### Phase 8: Shared Computers
**Delivers:** the [Computers](spec/computers.md) part except the preview, and screens A and D.
**Starts when:** phases 2 to 7 have landed on the unit's branch.
**Machines:** Linux VMs on a Mac to build; **two real Linux machines with KVM before the release**. To settle before they are rented: whether 32 GB of memory each is enough for the proofs of this phase and the next, in place of 64 GB.

- [x] 8.1 KubeVirt on the Site, the guest image, and on by default with a per-machine switch. A Site whose machines all have Computers off doesn't load KubeVirt
- [x] 8.2 The Computer contract in the Site's scheduler: one pool, runs first, never evicted
- [x] 8.3 The platform tools to start and join one, and to work on it, under the existing permissions. Limits, the queue, and the size the organisation chooses
- [x] 8.4 Git through the relay, the push rules and the Computer credential
- [x] 8.5 Fresh VMs, a secret of the Computer's own at first boot, and a folder and branch for each piece of work
- [x] 8.6 The gate on the Site checks each call, the same tools in both harnesses. Record 4 completed
- [x] 8.7 Idle release, saving work at release, and *Couldn't save your work*
- [ ] 8.8 Test I8 on real machines, a disk that survives a restart, and scheduling across machines
- [x] 8.9 hq's screens: the card, waiting, the Computers page, the end, settings and *can't run here*
- [ ] 8.10 Start a Computer on a real server with Linux 7.0. Nested on a Mac it stopped while starting until three kernel settings were given, and whether a real server is affected is unknown

### Phase 9: A Computer's live preview
**Delivers:** spec Computers section 7.
**Machines:** Linux VMs, then real Linux.

- [x] 9.1 A preview address for installations: a wildcard name and certificate through the relay
- [x] 9.2 Opening a Computer's app on a ticket

### Phase 9b: Environments and secrets
**Delivers:** the [environments and secrets](spec/secrets.md) part. Added on 24 December: without it most real apps don't start in a Computer. Its screens are drawn for the owner before they are built.
**Machines:** Linux VMs.

- [x] 9b.1 Environments for secrets and variables, and today's moved into Default, with nothing lost
- [x] 9b.2 A workflow names its environment. Tested along the whole path of an approved workflow: approving, changing the environment, a missing name, a secret changed after approval, a run already going, and an older Site
- [x] 9b.3 Proving who you are again, and the switch *Computers may use this environment*
- [x] 9b.4 A Computer gets its one marked environment, and is shown never to get another
- [x] 9b.5 The decision record, and the guide

### Phase 10: A Mac, on Docker
**Delivers:** the [Mac install](spec/mac-install.md) part, as changed on 23 December ([ADR-0244](../../adr/adr-0244-a-mac-runs-agenthix-in-docker-as-a-solo-setup.md)). Most of it exists: the install on a Mac is 0.2's.
**Machines:** a Mac.

- [x] 10.1 Refuse adding a machine to a Mac's Site, and a Mac to another Site, with the reason (built in phase 3)
- [x] 10.2 Say on screen that a Mac's Site has one machine and no Computers. Anything beyond wording is sketched for the owner first
- [x] 10.3 Both ways of running agents in every release's checks: the install test and the isolation tests, on Docker and on K3s
- [x] 10.4 What of this unit a Mac's Site should have too, and doesn't yet, looked at feature by feature
- [x] 10.5 Know a Mac whatever runs its Docker: Docker Desktop, OrbStack, Colima or Rancher Desktop, by what Docker says of its machine

### Phase 11: Upgrading a whole Site
**Delivers:** cluster section 8.

- [x] 11.1 One maintenance window for every machine, backed up first
- [x] 11.2 A Site that had several machines restored from its backup, and one restored onto another machine started on the cluster

### Phase 12: Stretch: the container live preview on K3s, and its review
**Delivers:** the container live preview ported from Docker to K3s, and a security review of it. **What it's worth:** a Mac has no Computers, so there it would be the only live preview, and live preview covers most of what a Computer is used for. A Mac runs it on Docker as it is, so the review covers both ways. It stays a stretch, behind its review. It ships if the review passes. Otherwise it stays at its development stage and moves to a later release.
**The release doesn't wait for this phase.**

- [ ] 12.1 Port its runtime layer: about 4,700 of its 7,500 lines drive Docker (containers, services, guard, app forwarding)
- [ ] 12.2 The security review
- [ ] 12.3 Decide on the Room leftovers it carries: services whose image switches user, a list of allowed service images, and the STUN server setting

### Phase 13: Documents, QA and the release
- [x] 13.1 Architecture, concepts and the user guide. The guide drops Windows and says it is coming later. It says a Mac is a solo setup and that teams run hq on Linux
- [ ] 13.2 Prove moving from a Mac to Linux by backup and restore, including the change of processor type and from Docker to K3s, before the guide offers it
- [ ] 13.3 The migration steps from 0.2, written while moving the maintainers' own installation. The migration note
- [ ] 13.4 QA stories and tags, the full regression, and the screenshot walkthrough
- [ ] 13.5 The release notes and changelog name the breaking change, and say that a workflow using a variable name that is now refused stops until the variable is renamed and the workflow approved again
- [ ] 13.6 The pull request opens only once everything else for the release is ready, and the release is published soon after it
- [x] 13.7 Agenthix on one small Linux server, with 4 to 8 GB of memory and no KVM, and Computers off, checked before the release: how much memory it uses when idle, and how many agent runs fit in the rest
- [x] 13.8 A test run leaves nothing running, however it ends. Stopped partway, the install test deletes the machines it made, and the isolation suite its machine of an older system. Tried with a real stop
- [x] 13.9 A restore of a whole installation that stops partway can be run again, and `agenthix status` says that the restore didn't finish instead of suggesting an install. Proved by stopping a real one and running it again

## Deviations

- **Phase 1, I10 is a stub.** It proves the checked write on a local disk. Work returned from another machine waits for phase 4, as planned.
- **Phase 1, NodePorts are closed twice**, by K3s's own settings and by the firewall. Each is proved with the other absent.
- **Phase 1, the signing check asks for a version and a digest** on every image, and refuses a tag alone.
- **Phase 1, KubeVirt's system call filter is switched on**, so a Computer's pod meets the restricted level with no exception.
- **Phase 2, tokens move to Site-wide state in phase 3, not 2.** Until a second machine joins, one process issues and checks every token, so nothing would read the new state and no test could show it is needed. The provider keys never leave that process.
- **Phase 2, an agent's container sets aside 512 MB.** A small task's programs held 470 MB. While a run waits for room, containers idle for a minute are removed.
- **Phase 2, the Docker runtime stays.** The plan was to remove it. Since 23 December it is how a Mac runs agents (phase 10). On Linux, the demo and Sites already installed still run on it until phase 11.
- **Phase 2, a restore onto another machine still starts the Site in Docker.** It moves to the cluster with the Sites already installed, in phase 11.
- **Phase 3, no part of the Site runs on every machine, and run tokens stay in the Site's one process.** This replaces both 3.0 and the phase 2 note above. The Site reaches a run on any machine through the Kubernetes API, and a run reaches the Site at its one address in the cluster, so a relay on each machine would add a place where tokens are checked and nothing else. Phase 4 measures the delay on a second machine; if it is felt, this is looked at again.
- **Phase 3, the cluster's lasting token is never handed out.** The first machine makes one that works for 30 minutes, sealed for the new machine alone. A machine that joined with a token since expired came back after a restart.
- **Phase 3, a removed machine's own certificate is not revoked**, because Kubernetes can't revoke one. Every other machine's firewall closes to its address, and its node is deleted.
- **Phase 3, a Site's machines need fixed addresses at which they reach each other.** A Site of one follows a new address by itself. One of several says what to do. A machine at home and one in a cloud need a private network that joins them.
- **Phase 3, a Site on several machines is moved, or its first machine erased, only once the others are out.** Restoring a lost one, and upgrading all its machines together, are in phase 11.
- **Phase 3, a new Site still takes the name of its first machine.** The screens show the Site's name apart from its machines', but no fleet admin can choose or change it yet, which the spec asks for. It is task 5.4, now done.
- **Phase 3, not on the screens yet:** the Computers switch and count wait for Computers (phase 8), and runs and projects per machine for phase 4.
- **Phase 4, runs of the same work may share a working copy, on one machine only.** Looser than R3 and test I9 as written. Two workers of one conversation in one workspace share a branch's copy today, and so do a task's run and a message in its thread. A run that would use a copy held on another machine is refused.
- **Phase 4, an overflow run mounts its project's files instead of copying them.** The copy was built first. On two machines, commits came home while a run worked, but bringing home what it had not committed failed. A trial on 23 December then timed both on this repository (10,272 files), between two virtual machines on one Mac whose network answers in about 0.8 ms, slower than most wired networks:

  | | Local disk | Mounted, packages and build output on local disk | All of it mounted |
  |---|---|---|---|
  | Install, build, type check and test | 26 s | 31 s | 61 s |
  | A one-turn change with one search, one test and a commit, first time | 1.7 s | 8.3 s | not measured cleanly |
  | The same, next time | 0.6 s | 4.2 s | 4.5 s |
  | Of that, one search of the whole repository | 0.03 to 0.2 s | 2.7 to 4.6 s | 2.6 s |

  Searching costs most, since each file is opened across the network. No commit was lost: with the home machine reading along, with the files server started again, and with the power of either machine cut. When the home machine lost its power, a working run paused, and went on once it was back. A run that is killed leaves Git's lock files, as on a local disk, which the Site must clear. A change is seen on the other machine in under 0.1 s, but a program there that watches files is not told of it.
- **Phase 4, a runner's container is on one machine at a time**, and all its runs join it. So its harness home, OpenCode's database included, has one writer, and every runtime and every kind of work can overflow.
- **Phase 4, the numbers that keep overflow in its place** are in `core/src/cluster/overflow.ts`. A run waits 10 seconds for home. It then goes only to a machine that keeps a quarter of its memory, and at least one more run's worth, free once the run is there, and that has a fifth of its disk free. A run at home waits rather than ending one from elsewhere. Each machine's host service says every minute how full its disk is, since Kubernetes knows only whether it is full.
- **Phase 4, a full disk stops new work and ends none.** With under 5% free, a machine is given no new container, a home's runs go nowhere else, and hq says that the site's disk is full. K3s's own settings would end working runs at that point, which gives no space back, so ours end them only with under 1% free.
- **Phase 4, a home machine's folder has one path on every machine.** The first machine's is the Site's own folder, as before. Another machine's is `<the Site's folder>-homes/<machine>`, on its own disk there and mounted everywhere else, so a pod is described the same wherever it runs. Only the first machine is given another's whole folder. A machine that is home to a project can't be removed. While a Site is upgraded, its first machine may name an image that another one doesn't have yet: upgrading them together is phase 11.
- **Phase 4, the process for another machine runs beside the Site's own and is not killed when a file call hangs.** It is a pod of its own on the first machine, one for each further machine, and costs one Node process of memory. The mounts give up a hung call by themselves, and the Site's own process answers for the other one: it refuses new requests once the files haven't answered for 3 seconds, and ends those under way after about 10. So nothing needs killing.
- **Phase 4, a write that was cut off is reported, never made again.** 4.7 said to read what is there and then repeat it. No general reading tells whether an upload, a commit or a deletion was done, so the person is told that it may or may not have been, and to check. Only deleting a project, removing a person and stopping an agent are asked again, by hq, since doing those twice does no harm.
- **Phase 4, the two-machine test runs the released Site** with a stand-in for hq, writing files of two projects without pause while the second machine's power is cut for 45 seconds. In one run, the other project had 753 files written meanwhile, the slowest in 41 ms, against 26 ms before. Every file that was said to be written was there and whole. The test found two faults, since fixed: started again, the process for the other machine didn't see its files, and one request waited 20 seconds.
- **Phase 4, small limits that stay:** each process counts its own runs toward the Site's limit; an idle container that belongs to another machine's project isn't removed to make room on the first machine; and deleting a project, or removing a person or an agent, waits until every machine answers.
- **Phase 5, a home moves only in a quiet minute.** The spec has new runs held while the running ones end. The copy goes on beside the work instead, and the switch waits until nothing has run on the project for 65 seconds, since a machine may see another's change up to a minute late. New runs are held only for a project that hasn't been quiet for an hour. So a move can take hours, and nobody notices it.
- **Phase 5, removing a machine is followed, not waited for.** The Fleet Console shows how many projects are left to move, and *Keep it in the site* ends it. Neither was on a board. A machine that is lost and still home to a project can't be removed until phase 6 can restore that project.
- **Phase 5, how a Site is named.** The name is asked for where the machine is confirmed, with the machine's name offered, and changed with *Rename…* on the Site's page. Neither was on a board. HQ's own Site is named after its machine at install and can be renamed too. Typed confirmations, such as Disconnect's, still ask for the machine's name, since they act on the machine.
- **Phase 6, restic keeps the hourly backups.** The records speak of sealing them as the nightly ones are. That format is written whole each time. Restic, an established open-source backup program, encrypts everything and stores only what changed, so it is used instead of a format of our own. It is in the host service's image. In a trial with 20,000 files, the first backup took 1.3 seconds and the next 0.9.
- **Phase 6, the first machine takes every backup**, since it has every other machine's folder mounted. It keeps the other machines' backups, and another machine keeps its own, HQ's included. The one that keeps it is the one with the most free disk, and changes only when it has taken none for a day.
- **Phase 6, the nightly backup stays as it was**, with its backup location. The hourly ones are kept for 24 hours, then one a day for 14 days. Going back to an earlier hour isn't offered yet.
- **Phase 6, a recovery key.** Only the first machine could open its own copy, which is of no use once that machine is lost. `agenthix backup recovery-key` makes a key for a person to keep, and the Backups card warns until there is one. This was on no board. The key to the copy is never on the machine that keeps it.
- **Phase 6, pushes from a Computer** cause a backup of that project alone, within about a minute. Phase 8 asks for it after each push. What is lost with a machine is then a minute of pushes, not an hour.
- **Phase 6, a lost machine that comes back** has its copy of a restored project removed, with anything done after the last backup. The Fleet Console says so before it restores. The restored Site itself, onto a new machine, is one machine again: bringing back a Site of several is 11.2.
- **Phase 6, what the proof on two machines gave.** One project with 20,000 new files, read from the other machine, was backed up in 21 seconds, and again with nothing changed in 10. A lost machine's project was back 103 seconds after the power was cut, the time to notice included, and an agent worked on it again. The whole Site came back on a clean machine from the copy the second one kept, with the recovery key. The proof found four faults, all fixed: files changed on one machine were read as they had been from another, a restore on a new machine set up no K3s, restored files belonged to the wrong user, and K3s stopped in its first seconds never finished starting.
- **Phase 7, no relay with a public door was added on a Site's machine.** Files opened in the browser go out on the one line the Site's first machine already has to its relay (ADR-0154), fed by each project's home machine. Its proof on two machines passed. Its speed was not measured.
- **Phase 8, the agent stays on the Site** and works on the Computer through tools, with full control of it. The spec had each agent in a restricted container inside the Computer, without root or Docker. The owner chose this on 24 December, after a short test in Claude Code and OpenCode. It removes 8.5's channel that the relay can't read, since no run and no credential is sent in.
- **Phase 8, the line for Computers is kept in hq, not in the Site.** hq holds the records, the limits and each one's place, and asks the Site only whether there is room now. One that waits counts toward its project's limit. A machine takes a Computer only with a quarter of its memory and of its disk left free beside it, and none starts while a run waits for a place.
- **Phase 8, the tools are `list_computers`, `start_computer`, which joins one too, and `release_computer`.** The first needs no permission, and the other two ask unless changed. The tools that work on a Computer (`computer_run` and the rest) have no setting of their own: being let onto it is the permission. An organisation turns Computers on: they are off until then.
- **Phase 8, a Computer reaches one port of its own Site, not hq's relay.** The spec says "its relay", and "never a Site's ports". hq's address may be a private one, which is closed to a Computer. The port answers only what `site/src/computers/door.ts` lists, and hq decides each request anew, so what is released has nothing from that moment.
- **Phase 8, how one enters.** hq makes a ticket for each start, good for one entrance, and the Computer a secret of its own, of which only the hash leaves it. In place of the project's Git credential, that secret is what it fetches and pushes with.
- **Phase 8, what a push may do** is stricter than the spec: a branch a push made is only ever added to, and rewriting one is refused. The branches of tasks and conversations are refused too, since work goes on in their own folders at the Site.
- **Phase 8, saving at release.** What isn't committed is pushed as a commit on the branch it is on, and nothing in the Computer is changed, so it can be tried again. A branch that Agenthix doesn't take, such as `main`, is pushed beside it as `saved-<the Computer>-<branch>`. What Git ignores, and what was put away with `git stash`, isn't saved.
- **Phase 8, the screens so far** are the project's Computers page and the organisation's settings. Everyone who works in the project may start, keep or release one, since it is shared; only a project admin may release one that can't save its work, in a closed project too. Computers that ended in the last day stay listed, with the branches their work is on. The person one was started for is told ten minutes before it is released for being unused. *Join* and the card in a conversation wait for 8.6.
- **Phase 8, the Computer's image starts from Ubuntu's own kernel, taken out of its wrapper.** For ARM, Ubuntu packs it for a machine's firmware to start, which a virtual machine started directly can't use. The image's start test runs the whole system on an emulated processor, so it needs no virtualisation and runs wherever images are built.
- **Phase 10, the install test runs twice in CI**, with agents in a K3s cluster and in Docker. CI has no Mac that can run Docker, so for the second the runner is given the name and the address that Colima's machine has, by which the host service knows it. What agents in Docker can't reach is proved by the container suites a release runs already. What they can't reach on K3s needs nested virtualisation, so a maintainer runs that suite before each release.
- **Phase 10, what else of this unit a Mac's Site should have (10.4).** It has already what isn't about several machines: a Site's own name, the stricter checks before a run starts, and the check on a workflow's variable names. One thing it lacks could be added later: with the disk almost full, a Site on K3s holds new runs and says so, while one in Docker starts them, and hq says that the disk is full once one has stopped for it. Hourly backups need a second machine to keep them, so a Mac's Site keeps the nightly one.
- **Phase 11, how the other machines follow an upgrade (11.1).** The first machine has no way in to the others, and gets none: it says in the cluster which version they are to run, and each moves itself, to a newer published version whose images it has checked are signed. In a cluster the host service moves for a fix as well, since K3s and its rules come with it. The window waits up to 15 minutes for the machines that are on; a slower one follows once no run is on it.
- **Phase 11, a Site whose first machine was lost (11.2).** It comes back as a Site of one machine. The others are taken out and added again by a fleet admin, one by one, and each brings the projects whose files it still has. Projects of a machine lost together with the first one are not brought back: their hourly copies were on the first.
- **Phase 10, both ways of running agents were installed and tried.** In Docker on a Mac, and on a Linux machine that says it is Docker's own: install, a conversation, a backup and an upgrade, and on the Linux one a task an agent carried out in a container. A Linux Site that already runs in Docker stays there through an upgrade, and moves to K3s when HQ is erased and restored on the same machine. That move stopped partway at first, since the Fleet Console was on a network Docker had to make again; fixed.
- **Phase 13, a small server.** On 4 GB and 2 processors without KVM, Agenthix installs in 79 seconds, takes 1.5 GB when idle and has room for four agents at work. The next one waits. Kubernetes had not counted what HQ and the machine use, so only the count of five containers stood in the way of filling it; memory is now kept back for them. With 8 GB, memory allows about twelve by the same sum, not tried, and the default count is five.
- **Phase 13, the steps from 0.2 are written before they were walked.** An upgrade from 0.2 on Linux keeps the site in Docker, and a backup brought back, or a move, puts it in K3s. So the steps are the upgrade and then a restore, which are tested apart. 13.3 stays open until the maintainers' own installation has gone through them in one go.
- **Phase 13, from a Mac to Linux.** Proved from Docker to K3s by a test of its own (`scripts/cluster/install.mjs --from-mac`): an export from an installation in Docker, restored on a new Linux machine, where the agent works on the same project again and the Fleet Console opens. Both machines had ARM processors. 13.2 stays open for the change of processor type, which needs an Intel or AMD server: the rented machines of 8.8 and 8.10 will do.
- **Clean runs from start to end.** The two-machine install passed whole after its script had changed: joining, a restart, renaming, leaving and joining again, hourly backups, a machine lost with its project restored, a project moved off a machine that leaves, a backup, an upgrade, an erase and restore, an uninstall, and everything back from the hourly backup. The upgrade from an older K3s passed whole too, in 58 seconds for two machines; three earlier tries stopped on mistakes in the test, which are corrected. After memory was kept back for the machine, the cluster's tests of a full machine, overflow, limits and Computers passed again; the rest of the isolation suite was not repeated.
- **Phase 9, the preview address.** Most of 9.1 is there from the container live previews: a wildcard name set with `agenthix front-door on --previews`, a certificate for each app on its first open, and the relay answering those names. What is left is that hq allows a certificate, and the relay an entry, for a Computer's app too, without the container live previews switched on. That needs the record of a Computer's app, so it is built with 9.2.
- **Phase 9, who opens an app, and with what.** The spec let Viewers open one. They don't see a project's work anywhere else, so its Members and Admins do. It also limited the agent's browser to the app. The agent now controls the whole Computer and runs its own browser there, so no such limit would hold, and there is none.
- **Phase 9, no switch of its own.** The container live previews stay behind theirs. A Computer's app needs Computers switched on, and a preview address.
- **Phase 9b, proof is the password alone.** The spec had an admin sign in again by the way they sign in. A sign-in with an Agenthix account may come straight back without asking anything, so it proves nothing. The spec now says so.
- **Phase 9b, an older Site and environments.** A Site from before this unit would refuse a workflow that names an environment, so hq doesn't send it one and says to update it. Workflows that name none keep their version's hash, and run there as before.
- **Phase 9b, a fault found on the way.** hq refused a run's whole result when it named a leak that couldn't be scanned, or a secret whose name starts with an underscore. Such a run never ended in hq. Fixed, with a test.
- **Phase 11, what its proof on two machines gave.** From K3s 1.36 to 1.37, the upgrade took 56 seconds with its backup, both machines moved, and what the older one held was kept. With the first machine gone and its disk too, the Site came back on a new one, and the other rejoined under its own name with its project, on which an agent then worked. Two faults were found and fixed: a new machine with the lost one's name was refused by the Fleet Console restored with it, and stayed out of the fleet; and a further machine's status said that no site runs there. The machine that was lost now leaves the fleet by itself once HQ is restored.
- **Phase 4 gained 4.6 to 4.8.** The plan had not said how the Site reaches files on another machine. A trial showed that doing so in the Site's own program would let one dead machine stop every project (see *Key decisions*). 4.1 comes after 4.6 and 4.7, since a home elsewhere needs both.
- **Phase 1, the suite runs on a maintainer's Mac, not in CI**, because it needs nested virtualisation.
