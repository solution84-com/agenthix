---
name: A Site on several machines
description: How a Site runs across one or more Linux machines on K3s: its two parts, adding machines, home machines and overflow runs, a lost machine, moving a project's home, files in the browser and upgrades.
created: 2026-12-22
---

# A Site on several machines

## 1. Today

A Site is one Node server on one machine, named after the machine. It starts agent containers with the Docker command line, about 3,600 lines across 23 files: the agent runtime, the executor and its outbound proxy, branches, sign-in, the model relay and the link to hq. Files reach a run through local bind mounts: the project's folder, each repository's main branch read-only, and the harness home. Each conversation's turns run in order, and the machine's slots are counted in one process. Nothing restarts a run whose container is lost. A project's folder is self-contained. Harness homes sit beside it, and the Site's records are in its own Postgres.

## 2. Two parts, on K3s

A Site splits into:

- **The Site-wide part:** the scheduler and queue, the Site's database, run tokens, the model relay's provider keys, and the link to hq. In this unit it runs on the Site's first machine. High availability for it is later.
- **The per-machine part:** what K3s places on each machine. That covers agent containers (runc, with Landlock), Computer VMs (KubeVirt), the network mount and the per-machine endpoints a run needs nearby (gate, platform tools, model relay).

**K3s places the work; our code decides what runs and where it may go.** The Site asks the Kubernetes API for pods, runs commands in them with exec, and watches them with the watch API. That replaces `docker run`, `docker exec` and Docker's event stream. A Site on one machine is a K3s cluster of one, so there is one way to run work, not two.

What carries over unchanged: hq's run capability, signed for the Site and renewed every 15 minutes. Each conversation's order. One boundary per container. The rules of what a container may mount. The Site's tokens move from the Site process's memory into Site-wide state, so any machine's endpoint can check them.

## 3. Adding and removing a machine

- **Adding** follows today's *Add a site* steps: a one-time code, the host service on the new machine, the name and fingerprint compared, and the fleet admin's confirm (ADR-0107, ADR-0115). The fleet admin chooses *Add a machine to this Site* rather than *A new Site*. The host service joins the machine to the Site's K3s cluster over WireGuard and sets the host firewall from K3s's documented port list.
- **Linux only**, kernel 6.12 or later, and **the same processor type as the Site's other machines** (x86-64 or ARM64). The join refuses anything else with the reason: an old kernel with the way to upgrade, a Mac (R9) with *a Mac runs as a Site of its own*, a different processor type with the Site's type.
- **A Mac's Site takes no other machine.** Adding one is refused, with the reason and the two routes: run Agenthix on Linux, or add the Linux machine as a Site of its own.
- **Each machine** reports its free disk, memory and CPU, and whether it has KVM. Computers are on by default where it has KVM.
- **Removing** a machine first moves the home of every project on it (section 6), then drains its runs, then leaves the cluster. A machine whose projects can't be moved, because nothing else has room, is refused, with the reason.
- **A Site is no longer named after a machine.** It keeps the name it had, and a new Site is named by the fleet admin. Machines keep their own names.

## 4. Home machines and overflow runs

- **Each project has a home machine**, holding its folder and its harness homes. A new project's home is the machine with the most free disk, ties broken by the fewest projects. Machines below a disk floor are refused. Members never see it (R1).
- **A run is placed on its own.** It goes to the home machine when there's room, using local disk as today.
- **An overflow run** goes to another machine with room to spare, once home has had none for a short while. It **mounts the project's files** from the home machine at the paths they have there, and writes them there, so nothing is copied out or brought back. If the home machine stops, the run pauses, and fails if the home stays away.
- **One machine at a time writes a Git working tree, and a runner's home** (R3). The Site records which machine holds each, and refuses another. A spike run on 21 December saw two writers on one tree over NFS silently lose 45 commits. With one writer, a trial on 23 December lost none, also when either machine lost its power.
- **The mount** is NFS 4.2 over WireGuard between machines. It serves single folders: a project's files, and the harness home of the runner, each only to the machine whose run uses it and only while it runs.
- **The order of a conversation** holds across machines. The queue is Site-wide.
- **Capacity is finite and visible.** Work that can't be placed waits, and says *waiting for room on the Site* rather than starting and failing.

## 5. A lost machine

- A machine silent for the Site's timeout is lost. Its runs are restarted on other machines, from the last state the conversation recorded.
- Its projects can't be reached until it returns or they are restored ([backups](backups.md)). Members see *the project's files can't be reached right now*, and runs on those projects wait. Fleet admins see which machine.
- A running Computer for such a project keeps working, but its pushes wait until the project is reachable.

## 6. Moving a project's home

It's rare, minimal, and done by the Site, never by a member: when a machine's disk is nearly full, under sustained overload, or when a machine is removed.

1. Copy the project's folder and harness homes to the new home while work goes on.
2. Hold new runs on the project for a short lock, and wait for running ones to end.
3. Copy what changed since step 1, switch the home, and release the lock.

Moving a project to another Site is later.

## 7. Files in the browser

One line per Site to its relay, from its first machine. The home machine serves a project's bytes to it. No relay is added to a Site's machine, which would give a machine that holds files a public door (ADR-0154). More relays come later.

## 8. Upgrades

The whole Site is upgraded in one maintenance window: backed up first, then every machine moves to the same version. A machine can't join on a different version.
