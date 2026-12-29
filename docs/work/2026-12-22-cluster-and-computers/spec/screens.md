---
name: Screens
description: Every screen this unit adds or changes, in hq and the Fleet Console. Each element is marked reused, changed or new, and the wireframes are in boards/.
created: 2026-12-22
---

# Screens

The owner reviewed the wireframes, one board per area, on 22 December 2026. They're kept in [boards/](boards/). Every element on a board is marked:
- **reused**: today's screen, or wording from the first approach to Computers, as it was
- **changed**: with the reason
- **new**

Computer screens were described in words before and never drawn, so what's reused there is wording and layout.

## A. Computers (hq)

- **The agent's card** *Start a Computer?*, with *Start* and *Not now*. Reused.
- **Waiting:** *The Site is full. You're 2nd in line. Agent runs go first.* with *Leave the queue*, and no time estimate. Changed: one pool per Site, runs first.
- **At the project's limit:** *Join* the running Computer. Reused.
- **The project's Computers page:** each Computer with its state (starting, running, about to be released, couldn't save your work), who's in it, and *Release*. No machine is named. Changed, for R1.
- **A Computer's end:** *Released in 10 minutes*, with *Keep it* and *Release now*. Reused.
- **The live preview**, labelled with folder, port and branch. Reused.
- **Organisation settings for Computers:** on or off, Shared Computers per project, idle time. Reused, cut to what this unit has.

## B. A Site and its machines (Fleet Console)

- **Dashboard:** a tile per Site, with its machines. Changed: a Site is no longer one machine.
- **The Site's page:** the Site's own name. Today's cards stay:
  - Runs: changed, counted across machines
  - Version
  - Backups: changed, hourly
  - Health: changed, the Site's verdict from its machines
  - Protections
  - System
  - Notify
- **Machines:** a new table with a row per machine, showing its name, health, room (disk, memory, CPU), whether it can run Computers (or why not) and a Computers on/off switch. It replaces a per-machine risk confirm from the first approach to Computers.
- **Add a machine to this Site:** today's code-and-fingerprint steps, with the Linux kernel check. Changed.
- **Remove a machine:** lists the projects whose home moves, and refuses with the reason when nothing has room. New.
- **Upgrade the Site:** one window for every machine. Changed.

## C. A project whose home machine is down (hq)

- Members see *Storefront's files can't be reached right now. Agenthix is trying to reach them.* No machine is named. New, beside today's notice for a project with no Site.
- Runs show *Waiting: the project's files can't be reached*. A running Computer carries on; its pushes wait.
- Fleet admins see the machine's name and a link to it in the Fleet Console.

## D. Computers can't run here

- Members see *Computers aren't available on this Site*, and *Start a Computer* is disabled with the reason. New.
- **On a Mac**, fleet admins see the reason, *Computers need a Linux machine with hardware virtualisation. This one is a Mac*, and the routes: *Run Agenthix on a Linux machine with hardware virtualisation*, or *Add a Linux machine as a Site of its own*. A Mac's Site can't take another machine (spec R9). New.
- **On a Linux Site** whose machines have no KVM, fleet admins see *This machine has no hardware virtualisation*, and *Add a machine with hardware virtualisation to this Site*. New.

## E. Backups (Fleet Console)

- **The Backups card:** *Every hour, kept on another machine*, or *On this machine only* for a Site of one machine with no location set. Changed.
- **A machine is lost:** the projects it was home to, each with its last backup. *Restore on [the machine with most free disk]*, all or one by one. New.
- This shows only what is agreed. The retention ladder and point-in-time restore are later.
