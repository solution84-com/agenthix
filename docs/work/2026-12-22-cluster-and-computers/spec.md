---
name: A Site on several machines, Computers and backups: spec
description: One design for a Site that runs across several machines, isolated Computers in the same pool, hourly backups, and what a Mac runs. It covers the overview, the rules every part follows, and the decisions behind them.
created: 2026-12-22
---

# A Site on several machines, Computers and backups: spec

**Status:** Approved by the owner on 22 December 2026. The design was agreed with the owner between 21 and 22 December 2026, and the screens were reviewed on 22 December.

The three parts ship together because none works without the others. Computers are scheduled by the multi-machine Site. A Site whose machine can be lost needs backups on another machine. A Mac, where many people first try Agenthix, runs a Site of one machine in Docker, with no Computers.

| # | Part | File | In one line |
|---|---|---|---|
| 1 | A Site on several machines | [spec/cluster.md](spec/cluster.md) | A Site becomes logical: K3s across one or more Linux machines, each project with a home machine, runs placed anywhere with room |
| 2 | Computers | [spec/computers.md](spec/computers.md) | Shared, isolated Linux VMs on KubeVirt, in the same pool as runs, with live preview and Git push |
| 3 | Backups | [spec/backups.md](spec/backups.md) | Each project and the Site's database, sealed every hour and kept on another machine. Restoring a lost machine's projects |
| 4 | The Mac install | [spec/mac-install.md](spec/mac-install.md) | In the Docker the Mac has, as hq and a Site of one machine, with no Computers |
| 5 | Screens | [spec/screens.md](spec/screens.md) | Every screen that is new or changes, each marked reused, changed or new |
| 6 | Proving isolation | [spec/isolation.md](spec/isolation.md) | Today's guarantees, proved again on K3s before anything is built on it |
| 7 | Environments and secrets | [spec/secrets.md](spec/secrets.md) | Secrets kept per environment, named by workflows, and given to a Computer only where a project admin said so |

## Purpose and outcome

Today a Site is one machine, named after it, and agents run only in containers on it. An organisation that outgrows one machine can only add another Site, and nothing moves work between them. Nothing gives an agent a machine of its own on which to build and run an app. A Site's backups are nightly, and are kept on the same machine unless an administrator sets a location.

This unit lets a Site span several machines without members ever seeing one. It gives agents isolated Computers in the same pool, and backs every project up hourly onto a machine other than its own.

Done when:

- A Site of two Linux machines runs a project's work on either one. Each project's files live on its home machine. A run started while the home machine is full runs on the other machine, on its own copy, and its work returns without loss.
- A second writer to a Git working tree is refused.
- An agent takes a real task, starts a Shared Computer, builds and runs the app in it, and opens its live preview. It pushes its branch to Agenthix, and the person approves the result.
- A machine that is switched off mid-run: its runs restart on the other machine. Its projects show as unreachable until it returns or they are restored.
- A backup of hq and its Site is restored, and a lost machine's projects are restored onto the other machine.
- On a Mac, the install runs hq and a Site in the Docker that is there, and says why Computers can't run there. Adding a machine to a Mac's Site, or a Mac to another Site, is refused with the reason.
- Every rule in [proving isolation](spec/isolation.md) has a test that passes on K3s.

## Rules every part follows

- **R1. Members never see machines.** A project, run or Computer never shows the machine it is on. Only fleet admins see machines, in the Fleet Console.
- **R2. Today's isolation holds on every machine** (ADR-0066, ADR-0117, ADR-0167, ADR-0173): one boundary per container; a container reaches only what it may; only signed images run; commands are contained by Landlock; the machine's own ports and the cloud metadata address are out of reach.
- **R3. One writer per Git working tree, enforced by Agenthix.** No two runs ever write to the same working tree, on any machine.
- **R4. A Computer is always an isolated VM**, even on a person's own machine. Agenthix is for work shared with other people, so anyone invited in must be safe. No Computer runs as a container on a shared kernel.
- **R5. Prefer community-maintained pieces over our own.** Where Kubernetes has a standard piece, use it. Our own code covers only what has no equivalent, which today is Landlock and our signing check.
- **R6. Agent runs go first.** When the pool is tight, a waiting run is placed before a waiting Computer. A running Computer is never moved or evicted.
- **R7. Linux kernel 6.12 or later on every machine that runs work**, because agent runs need version 6 of Landlock. The install refuses an older kernel and says why.
- **R8. Every byte a person opens travels through a relay on a ticket hq signed** (ADR-0153, ADR-0169), whichever machine holds it.
- **R9. A Mac is a solo setup.** A Mac runs hq and a Site of one machine in Docker, without Computers, and nothing else joins it. A Site of several machines is Linux only, and every machine in a Site has the same processor type, because a project's installed packages and built files often work on only one type. Teams run hq on Linux.

## Words used in this spec

| Word | Meaning |
|---|---|
| **Site** | Where agents run and project files are kept, as today. A Site is now logical: one or more machines, run as one K3s cluster |
| **Machine** | One computer in a Site. Users of the product say "machine". The Kubernetes term "node" appears only where the code needs it |
| **Site-wide part** | What a Site runs once: the scheduler and queue, its database, tokens, the link to hq. In this unit it runs on the Site's first machine |
| **Per-machine part** | What runs on every machine: containers and VMs, the sandbox, mounts |
| **Home machine** | The machine that holds a project's files and harness state. Chosen by the Site and never shown to members |
| **Overflow run** | A run placed on a machine other than its project's home, because the home has no room |
| **Computer** | An isolated Linux VM in the Site's pool, used by agents to build and run an app. In this unit, always a **Shared** Computer: one project's, joined by its members and agents |
| **Nesting** | Running a VM inside a VM. The test machines do it, to try Computers without a server |

## Decisions

Drafted on the unit's branch as Accepted in phase 1, with the owner's approval. The numbers are the next free ones.

| # | Record | Scope |
|---|---|---|
| 1 | *A Site is logical: one or more machines run as one K3s cluster* | The Site-wide and per-machine parts; K3s, not our own scheduler; the first machine holds the Site-wide part in this unit. Amends ADR-0108 (a machine carries at most one Site; a Site may now span machines) and ADR-0086 (what "the Site" process is) |
| 2 | *Isolation on Kubernetes uses its standard pieces; Landlock and our signing check stay ours* | NetworkPolicy replaces ADR-0066's mechanism, not its rule. Pod Security. ADR-0117's signing check is the admission gate, because the community admission controller can't yet verify our signatures. The host firewall is set from K3s's port list. Kernels older than 6.12 are refused |
| 3 | *Each project has a home machine; overflow runs work on their own copy* | The home is chosen by free disk; one writer per working tree; harness state read over a network mount; rare moves. Amends ADR-0074 and ADR-0199 for overflow runs, and checks ADR-0173 over the mount |
| 4 | *A Computer is a Shared VM on KubeVirt, in the Site's pool* | Machines with KVM; on by default with a per-machine switch; runs first; never evicted. Reaches the project only through its Site, and returns work by Git push. The agent stays on the Site and controls the Computer fully, through tools the gate checks |
| 5 | *A Mac runs Agenthix in Docker, as a solo setup* | hq and a Site of one machine in the Docker that is there; nothing joins it, and it joins nothing. No Computers. K3s is for Linux, so the Site keeps two ways of running containers, both tested for every release. A Site's machines share one processor type |
| 6 | *Hourly backups are kept on another machine, the Site's database included* | Extends ADR-0112 and ADR-0119 |

**Looked at again and kept:** ADR-0154 (a machine carries a Site or a relay). A Site of several machines has one line to its relay, from its first machine.

## Build order

1. Prove isolation on K3s. **A gate:** if any guarantee can't be met, the choice of K3s is reopened before anything else is built.
2. The Site contract, and a K3s cluster of one machine.
3. Adding and removing machines.
4. Home machines and overflow runs.
5. A lost machine, and moving a project's home.
6. Hourly backups.
7. Files in the browser from every machine.
8. Shared Computers.
9. A Computer's live preview.
10. The Mac install.
11. Upgrading a whole Site.
12. A stretch item: porting the container live preview to K3s and reviewing its security. The release doesn't wait for it.
13. The release.

## Rollout

- **0.3 is a breaking change, with no automated upgrade.** A Site on Linux moves from Docker to K3s. One on a Mac stays on Docker. Moving an installation from 0.2 is a sequence of documented steps, written while moving the maintainers' own installation and published as a migration note. The release notes and the changelog name the break ([versioning](../../architecture/versioning.md#breaking-changes)). The databases still carry their rows forward by migration.
- **Windows is not supported in 0.3.** The 0.2 guide lists Windows through Docker Desktop, which was never tested. The 0.3 guide drops it and says it is coming later.
- **No feature flag.** A change of architecture is carried by the upgrade, not a flag. Computers are switched on per machine by the fleet admin, and are on by default where the machine can run them.
- **The container live preview** stays at its development stage, unless the stretch phase's review passes.

## Not in this unit

- Personal and Elevated Computers, setups, website sign-ins filled in for an agent, putting files back, workflow Computers, usage, and watching or taking over a screen.
- A check before an agent's risky outward acts, and limits on agents' outbound internet access. These are a design of their own. Agent runs keep today's internet access.
- Computers on another Site (planned next), moving a project between Sites, more relays, replicas, and high availability for the Site-wide part.
- A Mac as one machine of a multi-machine Site.
- Windows. Computers on a Mac.
