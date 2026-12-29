---
created: 2026-12-22
description: On a Mac, Agenthix runs in the Docker that is already there, as hq and a Site of one machine, with agents isolated as they are today and no Computers. K3s, Sites of several machines and Computers are for Linux. The Site keeps two ways of running containers behind one interface, and both are tested for every release. A Mac joins no other Site and none joins it, and teams run hq on Linux.
---

# ADR-0244: A Mac Runs Agenthix in Docker, as a Solo Setup

**Date:** 2026-12-22, changed 2026-12-23
**Status:** Accepted

> *(Changed 2026-12-23, before anything was built on it.)* This record first chose a Linux VM that Agenthix would bring
> to a Mac, with K3s and nested Computers in it. The owner replaced that with the Docker a Mac already has.

## Context

A Site on Linux runs on K3s ([ADR-0240](adr-0240-a-site-is-one-or-more-linux-machines-run-as-one-k3s-cluster.md)), which
needs a Linux machine. Many people first try Agenthix alone, on a Mac, where most developers already run Docker Desktop
or its like. That is a Linux VM of its own, and it holds gigabytes of memory. It has no KVM, so no Computer can run in
it.

The Site reaches its containers through one interface with two implementations, Docker's and the cluster's. Docker's
runs agents isolated by Landlock, their own networks and the outbound proxy, as in 0.2.

## Options considered

- **A Linux VM that Agenthix brings, with K3s in it.** Computers would nest in it on Apple M3 or later, 3 to 10 times
  slower than on Linux. A second VM beside Docker's takes several more gigabytes of memory, and Agenthix would have to
  build, size, upgrade and repair it. Rejected.
- **K3s inside the Mac's Docker.** One way of running agents everywhere, but the cluster would have to be made,
  upgraded and proved isolated inside a privileged container, for nothing a person on a Mac would notice. Rejected.
- **A Mac as one machine of a Site of several.** Its processor type differs from most servers, and a Mac that sleeps
  stops a shared Site. Rejected.
- **The Mac's own Docker, as a solo setup (chosen).**

## Decision

1. **On a Mac, Agenthix runs in the Docker that is there**: hq and a Site of one machine, its agents isolated as they
   are today. Agenthix brings no VM.
2. **A Mac runs no Computers**, and says so with the reason.
   > *(Annotated 2026-12-26.)* Still so for every installed Mac.
   > [ADR-0249](adr-0249-a-macs-computers-are-started-by-a-helper-on-the-mac.md) describes an
   > internal alpha that runs only from a checkout.
3. **K3s, Sites of several machines and Computers are for Linux.** A Site on Linux always runs on K3s.
4. **The Docker way of running agents stays**, beside the cluster's. Both are behind the Site's one interface for
   containers, and each has its install test and its isolation tests in every release's checks.
5. **A Mac is a solo setup.** It never joins a Site with other machines, and none joins its Site. Adding either is
   refused with the reason. **Teams run hq on Linux.**

## Consequences

### Positive
- Nothing new to install, size or upgrade on a Mac, and no memory beyond what its Docker already holds.
- Agents are isolated on a Mac as well as on a server.

### Negative
- Every change to how agents run is built and tested twice.
- A Mac has no Computers, whichever Mac it is.
- Outgrowing a Mac means moving to Linux by backup and restore.

### Risks
- The two ways drift apart, so that an agent behaves differently on a Mac. Tests that both pass are the guard.
