---
name: Backups
description: Hourly sealed backups of each project and the Site's database, kept on another machine, and restoring a lost machine's projects.
created: 2026-12-22
---

# Backups

## 1. Today

Each machine takes a sealed backup every night at 02:00 (ADR-0112, ADR-0119). The Fleet Console lists them, exports one, goes back to an earlier night, and restores a lost site or hq. Unless a location is set, the copies stay on the machine itself.

## 2. In this unit

- **Hourly.** Each project's folder with its harness homes, and the Site's database, are sealed every hour. hq is backed up as today, and hourly too.
- **On another machine.** Each copy is kept on a machine other than the one it came from. A Site of one machine keeps today's behaviour and its warning, *on this machine only*, until a second machine or a location is added.
- **Incremental.** An hour's backup carries what changed since the last one.
- **The nightly backup's rules carry over:** a change scheduled at backup time waits for it, and a backup that finds a change running is taken when the change ends.

## 3. Restoring a lost machine's projects

When a machine is lost (see the cluster part, section 5), the Fleet Console lists the projects it was home to, each with its last backup. The fleet admin restores them onto the machine with the most free disk, all at once or one by one. Each restored project becomes reachable again from its last backup.

**What is lost:** work since that backup that was neither pushed to Agenthix from a Computer nor written by a run that had already returned its work. A push from a Computer has that project backed up on its own within about a minute, so only the last minute's pushes can be lost.

## 4. Later

A retention ladder (hours, days, weeks), restoring to a point in time, restoring one project on its own, and copies off the Site.
