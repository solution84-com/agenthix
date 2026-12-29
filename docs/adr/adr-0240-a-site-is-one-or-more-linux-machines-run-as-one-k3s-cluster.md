---
created: 2026-12-22
description: A Site is logical. It is one or more Linux machines run as one K3s cluster, with a Site-wide part on its first machine and a per-machine part on each. K3s places the work, and our code decides what runs and where it may go. A Site of one machine is a cluster of one. This amends ADR-0108 and ADR-0086.
---

# ADR-0240: A Site Is One or More Linux Machines Run as One K3s Cluster

**Date:** 2026-12-22
**Status:** Accepted

## Context

A Site is one Node server on one machine, named after it
([ADR-0086](adr-0086-the-execution-site-is-a-plain-node-server.md),
[ADR-0108](adr-0108-a-machine-carries-at-most-one-hq-and-one-site.md)), and it starts agent containers through the
Docker command line. An organisation that outgrows one machine can only add another Site, and nothing moves work between
Sites. Computers need machines with hardware virtualisation, scheduled with the runs, not apart from them.

## Options considered

- **Our own scheduler over Docker on each machine.** We would own placement, recovery after a lost machine, draining and
  joining. Rejected.
- **A Kubernetes distribution other than K3s.** Heavier to install on one machine, for nothing this design needs.
  Rejected.
- **K3s, on every Site (chosen)**, a Site of one machine included, so there is one way to run work.

## Decision

1. **A Site is one or more Linux machines run as one K3s cluster.** Every machine runs Linux 6.12 or later and has the
   same processor type.
2. **The Site-wide part** holds the scheduler and queue, the Site's database, run tokens, the model relay's provider
   keys and the link to hq. It runs on the Site's first machine.
3. **The per-machine part** is what K3s places on each machine: agent containers, Computer VMs, the network mount, and
   the endpoints a run needs nearby.
4. **K3s places the work; our code decides what runs and where it may go.** The Site uses the Kubernetes API (create,
   exec, watch, delete) in place of the Docker command line.
5. **A machine joins a Site** with a fleet admin's consent, as a Site joins today
   ([ADR-0115](adr-0115-a-site-takes-part-when-a-fleet-admin-or-cloud-adds-it.md)), and is trusted by its host service's
   key ([ADR-0107](adr-0107-the-host-service-alone-holds-a-machines-authority.md)).
6. **Members never see machines.** Only fleet admins do.

**Amends** ADR-0108: a machine still carries at most one Site, and a Site may now span machines. **Amends** ADR-0086:
"the Site" is its Site-wide part plus its per-machine parts, not one process.

## What this binds

- Nothing outside the Site's runtime layer names Docker or Kubernetes.
- A Site is named by the fleet admin, not after a machine.

## Consequences

### Positive
- A Site grows by adding machines, and work is placed for it.
- Runs and Computers share one scheduler and one pool.

### Negative
- The Site's runtime layer is rewritten: about 3,600 lines that drive Docker today.
- K3s is a dependency on every Site, and is installed and upgraded by the host service.

### Risks
- The Site-wide part has no standby. If the first machine is lost, the Site stops until it returns or is restored. High
  availability is later.
