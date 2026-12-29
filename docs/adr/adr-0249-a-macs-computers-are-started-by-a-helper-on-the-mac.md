---
created: 2026-12-26
description: On a Mac, Computers are virtual machines that a small program on the Mac starts for a development site on the same Mac. It calls the site, has limits of its own, and gives a Computer no network card. For now it is an internal alpha, run only from a checkout. This amends ADR-0243 and ADR-0244 for that alpha only.
---

# ADR-0249: A Mac's Computers Are Started by a Helper on the Mac

**Date:** 2026-12-26
**Status:** Accepted

## Context

A Mac's Docker has no hardware virtualisation to give, so a site there can run no Computer
([ADR-0244](adr-0244-a-mac-runs-agenthix-in-docker-as-a-solo-setup.md)). The maintainers build Agenthix on Macs, and could
try Computers only on test clusters, never beside the development servers.

## Options considered

- **K3s in a Linux virtual machine on the Mac**, each Computer a virtual machine inside that one. One way of running
  Computers everywhere. In trials on one Mac it built a large app several times slower than the chosen option, for a
  reason not found; it needs an M3 or newer, and it takes memory of its own beside Docker's. Rejected.
- **No Computers on a Mac at all.** Nothing to build, but nothing to try either. Rejected.
- **A program on the Mac that asks macOS for each virtual machine (chosen).**

## Decision

1. **A helper on the Mac starts the site's Computers**, from the same image as on Linux. The site asks it through the
   same small interface as it asks its cluster: room, start, list, end.
2. **Every Computer still sits behind its site.** hq knows nothing of the helper.
3. **The helper calls the site**, which can't reach the Mac. Both prove who they are before anything is read.
4. **A Computer has no network card.** The helper decides each connection: public addresses and its site's door.
5. **The helper's limits are its own**, whatever the site asks.
6. **It is an internal alpha.** It runs only from a checkout, is supported for nobody, and has no feature flag, since no
   installation contains it. ADR-0244 holds unchanged for every installed Mac.
7. **It is used only for development and debugging, on a single Mac.** It may become part of an app for the Mac later;
   nothing about that is decided.

## Consequences

### Positive
- Computers can be tried and developed on the Mac where the code is.
- Turning it into something people install needs no change in hq, nor in what a Computer is.

### Negative
- A second way to start and wall in a Computer, to be kept in step with the first.
- Its tests need a Mac, and are run by hand.

### Risks
- Someone finds it and relies on it. Its README, the script and the architecture say what it is.
- It drifts from what the cluster does. The rest of a Computer's life is the same code for both.
