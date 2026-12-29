---
created: 2026-12-22
description: In a Site of several machines, each project's folder with its harness homes and the Site's database are sealed every hour, incrementally, and kept on a machine other than the one they came from. A lost machine's projects are restored onto another machine. hq is backed up hourly too. This extends ADR-0112 and ADR-0119.
---

# ADR-0245: Hourly Backups Are Kept on Another Machine

**Date:** 2026-12-22
**Status:** Accepted

## Context

Each machine is backed up every night, sealed
([ADR-0112](adr-0112-every-backup-is-sealed-its-key-held-by-a-machine.md)), with the Site's authority carried in it
([ADR-0119](adr-0119-a-sites-backup-carries-its-authority.md)). Unless a location is set, the copies stay on the machine
itself. A Site of several machines can lose one, and with it every project whose home it was
([ADR-0242](adr-0242-each-project-has-a-home-machine-and-overflow-runs-mount-its-files.md)). A night is too much
work to lose.

## Options considered

- **Replicas of each project on a second machine.** These are live copies with their own consistency problems. Later.
- **Nightly, as today.** Up to a day lost. Rejected.
- **Hourly, incremental, on another machine (chosen).**

## Decision

1. **Every hour**, each project's folder with its harness homes, and the Site's database, are sealed incrementally.
2. **Each copy is kept on another machine** of the Site. A Site of one machine keeps today's warning, *on this machine
   only*, until a location or a second machine is added.
3. **hq is backed up every hour too**, while the Site it runs beside has several machines.
4. **A lost machine's projects are restored onto another machine**, chosen by free disk, each from its last backup.
5. **A backup is whole or it failed.** Each project is backed up by itself, so one with a file that can't be read holds up no
   other, and its earlier backups stay.
6. **What is about to change is locked and backed up first.** Before a project's files move, and before hq or a Site is upgraded
   or restored, the work on it stops, a new backup is taken and checked, and only then is anything changed. That backup
   is what is gone back to when the change fails. It is added to the others: for a move, none that another machine keeps is
   removed until the project has one of its new home elsewhere.

## Consequences

### Positive
- At most an hour of work is lost, and a lost machine doesn't take its projects with it.

### Negative
- Each hour's backup costs disk and some load on both machines.
- A project can't be worked on while the last part of its move runs, nor anything on hq or a Site while it is upgraded or restored.

### Risks
- Work pushed from a Computer after the last backup may be lost with the home machine. How to keep it is settled when
  the backups are built.
