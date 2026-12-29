---
name: Computers
description: Shared Computers in this unit. They are isolated Linux VMs on KubeVirt in the Site's pool, joined by a project's members and agents, with live preview and Git push. Covers what carries over from the earlier Computer design and what replaces it.
created: 2026-12-22
---

# Computers

## 1. What a Computer is

An isolated Linux VM in the Site's pool, used by agents to build, run and test an app (R4). It is not an editor for people: people delegate, then review what comes back.

In this unit every Computer is **Shared**: it belongs to one project, its members and that project's agents join it, and it carries on when the person who started it leaves.

## 2. Where it runs

- **On KubeVirt**, on any machine in the Site with KVM.
- **One pool with runs** (R6). The Site's scheduler places Computers like runs, on a machine with room. Runs go first when the pool is tight. A running Computer is never moved or evicted.
- **On by default** on every machine with KVM. A fleet admin can switch Computers off for a machine.
- A machine without KVM runs no Computers, and neither does a Mac ([Mac install](mac-install.md)). The screens say why ([screens](screens.md), D).

## 3. Starting, joining and waiting

- Starting or joining a Computer is a **platform tool**, with Always, Ask or Never like any other tool at the organisation, project and person levels. Its default is Ask. No new kind of permission is added.
- One tool does both: an agent joins a Shared Computer of its project, or asks to start one.
- **Limits:** the organisation turns Computers on, and sets how many Shared Computers a project may run at once (default 1). A request at the limit is offered *Join*.
- **Waiting:** when the Site has no room, a request takes a place in the Site's queue: first in, first out, skipping a project at its limit. The screen shows the place in line, with no time estimate, and says that agent runs go first.

## 4. Work in and out

- **In:** the project's repository is cloned into the Computer from Agenthix, through the relay, at each start. Its one remote is named `agenthix`. Dependencies install from the branch, with install scripts off.
- **Out:** only by a Git push to Agenthix, under the push rules. A push may create a branch, or update a branch a push created. `main`, tags, deletions and other refs are refused. A person merges into `main`.
- **Nothing is mounted or synced.** The Computer never sees the project's folder, and the Site never reads the Computer's disk.
- The Computer reaches the project through the relay, whichever machine it's on, so it doesn't matter where it runs relative to the project's home.

## 5. Life

- **Every start is a fresh VM**, destroyed at release. A Computer's record lasts.
- **Idle release:** released after the idle time the organisation sets (1 hour by default, at least 15 minutes). Everyone in it is told 10 minutes before, with *Keep it* and *Release now*.
- **At release:** uncommitted work in each folder is committed as work in progress and every local branch with unpushed commits is pushed. Then the VM is destroyed.
- **A Computer that can't save its work is kept**, never released automatically. It says *Couldn't save your work*, and tries again. A project admin may *Release anyway*.
- **A lost machine** loses what was neither pushed nor committed. Agents push as they go, so little is lost.

## 6. The agent works from the Site

The agent itself never runs in the Computer. Its harness (Claude Code or OpenCode), its model login and its run token stay in its own container on the Site, as for any run, and it works on the Computer through Agenthix's tools.

- **The tools:** run a command and ask about it later, read, write and edit a file, search, and list files. They are the same for every harness, and the Site serves them. Files are changed on the Computer itself, not on the Site and then sent over.
- **The gate checks each call on the Site**, before anything reaches the Computer, and records it like any other. *Never* on starting a Computer withholds them all. A command pattern set to *Never* holds on a Computer too. A command there isn't asked about one by one: the machine is isolated, and being let onto it is what a person approves.
- **Full control.** The agent works as a user who may become root without a password, and Docker is there. Building and testing a real product needs both, and the VM, not anything in it, is the boundary.
- **A folder and a branch for each piece of work.** A conversation or a task's run gets its own checkout and branch, so agents on one Computer don't disturb each other's files. They share the machine, so they can still reach each other's.
- **A cut connection loses nothing.** A command goes on in the Computer, and its answer is asked for again.
- **Sizes:** 4 GB of memory with 2 processors, or 12 GB with 4. The organisation chooses which, and 4 GB is the default.

### Isolation

- It dials out to its Site, and nothing in it listens. It reaches one port of its own Site and the open internet, never hq's or a Site's other ports, the machine's services or another Computer ([isolation](isolation.md), I8).
- It makes a secret of its own when it first enters, which never leaves it. No run, model key or run token is ever sent into it.
- **The one credential in it** is its own for the project's repositories in Agenthix (never a GitHub token). It is worth nothing after release. A secret of the project's reaches it only from an environment that a project admin marked for Computers ([environments and secrets](secrets.md)).
- **What is on a Computer can reach the model provider.** The agent reads files and commands' output, and what it reads goes to its model, the Computer's own credential included. The tools replace that credential in what they answer. They can't recognise it encoded or cut up, and they don't look at what a command itself sends out.
- Everyone in a Shared Computer can read and change all of it.
- **An agent looks at its app with a browser it runs on the Computer**, as it runs anything else there. Agenthix gives it no other.

## 7. Live preview

An app running in the Computer is opened in a person's own browser, apart from any work: a ticket hq signs for one person and one preview, the relay carrying the bytes, and a cookie for that host only (ADR-0169). Its Members and Admins may open it, as they may see its Computers; a Viewer or a Planner may not, since they don't see the project's work elsewhere. The agent offers it, once the app answers on a port, and it is opened from the conversation or the project's Computers page. It is labelled with its folder, port and branch. Installations need a preview address for this (a wildcard name and certificate), which is part of this unit.

Nothing connects to a Computer from outside, for this either. For each connection the Site asks, and the Computer dials the Site and joins it to its own port. An app is open to someone for 15 minutes at a time, and to no one once the Computer is released.

## 8. What carries over, and what changes

Computers were first approached as VMs placed by hq on machines of their own. That approach had a local backend without Kubernetes for one machine and an optional cluster backend for many.

**Carried over as it was:** Agenthix as a Git remote, with hq authorising each request; work returning only by push; fresh VMs; dial-out only; a credential of the Computer's own; the organisation's queue; the idle rule; *Couldn't save your work*; and the live preview through the relay. Its wording for these screens is reused ([screens](screens.md)).

**Replaced:**

| First approach | This unit | Why |
|---|---|---|
| A local backend without Kubernetes on one machine, and an optional k3s fleet backend | One backend: KubeVirt on the Site's K3s, a cluster of one included | One way to run Computers; we don't own scheduling code |
| hq queues Computers and calls host services directly, amending ADR-0107 | The Site schedules Computers like runs. ADR-0107 stands | The cluster is the Site's job |
| Kata Containers, with KubeVirt validated beside it | KubeVirt | Full VMs; the spike ran KubeVirt on K3s |
| Computers placed off the project's Site, on machines of their own, beside hq or a site only by recorded choice | In the Site's pool, on any machine with KVM, on by default with a switch per machine | One pool; reserving machines wastes them |
| Three security profiles | Shared only | The rest are later |
| The agent runs in the Computer, in a restricted container of its own, with runs and credentials sent in over a channel the relay can't read | The agent stays on the Site and works on the Computer through tools, with full control of it | No model key or run token in a machine others share, one gate, and an agent that can do anything a developer can there |
| A Mac's Computers on Apple's Virtualization.framework, run by the host service | No Computers on a Mac | One backend; no host helper |

**Later:** Personal and Elevated Computers; Your Computer and its setup; a project's setup and derived images; putting files back; workflow Computers; usage; watching and taking over screens; sign-ins filled in by the platform; the check before risky outward acts; Computers on another Site.

## 9. Settled during the build

- **How a run reaches the gate and the model relay:** it never leaves them. The agent stays on the Site (section 6), which was tried first in Claude Code and OpenCode: both finished a real task, and a connection cut for over a minute lost nothing.
- **A project's own services**, such as a database, start in Docker, which the agent controls.
