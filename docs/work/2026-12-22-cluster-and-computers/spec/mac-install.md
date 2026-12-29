---
name: The Mac install
description: Agenthix on a Mac in the Docker it already has, as hq and a Site of one machine, without Computers.
created: 2026-12-22
---

# The Mac install

Changed on 23 December 2026: the first version brought a Linux VM of its own to the Mac ([ADR-0244](../../../adr/adr-0244-a-mac-runs-agenthix-in-docker-as-a-solo-setup.md) says why it doesn't).

## 1. Today

On a Mac, Agenthix runs in Docker Desktop: hq and a Site of one machine, with agents in containers. Docker's VM has no KVM, so it can't run a Computer.

## 2. In this unit

- **That stays.** The install on a Mac is as in 0.2. The Site's agents run through Docker, isolated as they are now, and K3s isn't installed.
- **No Computers on a Mac**, whichever Mac it is. The Fleet Console and hq say why.
- **A Mac is a solo setup** (the owner, 22 December). It runs hq and a Site of one machine. It never joins a Site with other machines, and no machine joins its Site. Three reasons:
  - A Site of several machines is always Linux, on K3s.
  - A Mac's containers are ARM while most Linux servers are x86-64, and a project's installed packages and built files often work on only one type.
  - A Mac that sleeps would stop any Site it shared, since the Site-wide part runs on the first machine.
- **Teams run hq on Linux.** A run renews its permission from hq every 15 minutes. If hq is on a Mac that sleeps, work on any other Site stalls within minutes.
- **What else a Site of several machines has, a Mac's doesn't:** overflow runs, and hourly backups on another machine. It keeps the nightly backup.
- **Live previews on a Mac** stay as they are, in development builds, until the container live preview passes its review (plan phase 12). It then gives every Mac live preview, which covers most of what a Computer is used for.
- **Outgrowing a Mac** means moving to Linux: back up on the Mac and restore on Linux. The guide promises this only once plan task 13.2 has proved it, including the change of processor type and from Docker to K3s.
- **Both ways of running agents are tested for every release**: the install test and the isolation tests, on Docker and on K3s.

## 3. Later

- Computers on a Mac, side by side with Docker rather than nested. These were measured as fast as plain Linux, but need a host helper that starts VMs on the Mac, a second authority the host service doesn't have (ADR-0107).
- Windows.
