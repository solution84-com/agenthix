---
created: 2026-12-22
description: In a Site of several machines, each project has a home machine that holds its folder and harness homes, chosen by free disk and never shown to members. A run goes to the home when there is room, and otherwise to another machine, where it works on the project's own files over a network mount. Agenthix enforces one machine per Git working tree and per runner's home. Moves are rare. This amends ADR-0074 and ADR-0199 for overflow runs.
---

# ADR-0242: Each Project Has a Home Machine; Overflow Runs Mount Its Files

**Date:** 2026-12-22
**Status:** Accepted

## Context

A run mounts its project's folder from local disk
([ADR-0074](adr-0074-a-container-is-keyed-on-its-boundary-and-its-runner.md),
[ADR-0199](adr-0199-a-run-mounts-its-owners-container-folder-never-the-owners-folder.md)). With several machines, a run
may be placed away from the files. A spike on 21 December 2026 found that two writers on one Git working tree over NFS
silently lost 45 commits, so this record first gave overflow runs a copy of their own.

Two things changed that. The Site now refuses a second machine a working tree that one holds. And a trial on 23 December
with one writer lost no commit, also when either machine lost its power. The copy, built first, needed its own way out,
way home and recovery, left installed packages behind, and served code alone.

## Options considered

- **One machine holds every project's files.** A bottleneck, a single point of loss, and most runs would work over the
  network. Rejected.
- **Overflow runs on their own copy.** Fast while a run works, but the copy and its return cost time and code, and only
  Git can return work safely. Rejected after it was built.
- **One object store or shared file system for the organisation.** Every run would work over the network or copy, not
  only overflow. Rejected.
- **Pin each conversation to one machine.** Defeats placement. Rejected.
- **A home per project, with overflow runs on the project's files over a mount (chosen).**

## Decision

1. **Each project has a home machine**, holding its folder and harness homes. It's chosen at creation as the machine
   with the most free disk, ties broken by the fewest projects, above a disk floor. Members never see it.
2. **A run goes to the home** when it has room. Otherwise it waits briefly, then goes to a machine that has room to
   spare.
3. **An overflow run mounts the project's files** and the runner's harness home from the home machine, over NFS 4.2 and
   WireGuard, and writes them there. Only the folders it uses are served, and only to its machine, while it runs.
4. **One machine at a time writes a Git working tree, and a runner's home.** The Site records which, and refuses
   another.
5. **Moves are rare:** the disk is nearly full, there's sustained overload, or a machine is being removed. A move copies
   the files, takes a short lock, then switches.

**Amends** ADR-0074 and ADR-0199: an overflow run's mounts come from its project's home machine.

## Consequences

### Positive
- Projects spread across machines, and a busy home doesn't block work.
- There's nothing to copy out or bring home, installed packages come along, and every kind of work can overflow.

### Negative
- An overflow run works more slowly. In the trial, install, build and test took 61 s against 26 s, and one search of
  10,000 files 3 to 5 s against 0.2 s or less.

### Risks
- An overflow run depends on two machines. If the home stops, the run pauses, and fails if the home stays away.
- A program that watches files isn't told of a change made on another machine.
