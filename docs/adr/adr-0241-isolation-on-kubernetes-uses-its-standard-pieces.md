---
created: 2026-12-22
description: On K3s, today's isolation is kept with Kubernetes' standard pieces (NetworkPolicy, Pod Security), and only what has no equivalent stays ours. That means Landlock and our signing check, which is the admission gate until the community controller can verify our signatures. The host firewall is set from K3s's port list, and machines with kernels older than 6.12 are refused. This replaces ADR-0066's mechanism, not its rule.
---

# ADR-0241: Isolation on Kubernetes Uses Its Standard Pieces; Landlock and Our Signing Check Stay Ours

**Date:** 2026-12-22
**Status:** Accepted

## Context

Today a Site isolates agents with a private network per boundary
([ADR-0066](adr-0066-a-site-reaches-its-agents-over-a-private-network-per-boundary.md)), signed images only
([ADR-0117](adr-0117-a-host-service-runs-only-signed-published-images.md)), Landlock for commands, and a host firewall
that keeps containers off the machine and the cloud metadata address. Moving to K3s
([ADR-0240](adr-0240-a-site-is-one-or-more-linux-machines-run-as-one-k3s-cluster.md)) means every guarantee must be met
again. We prefer community-maintained pieces over our own.

A spike on 21 December 2026 found that the community admission controller (Sigstore policy-controller 0.15.1) cannot
verify our cosign version 3 signatures. It also found that K3s's NodePort range answers on every machine by default.

## Options considered

- **Our own mechanism for each guarantee, as today.** More code to own. Rejected.
- **Standard pieces for every guarantee.** Not possible yet for signatures, and nothing replaces Landlock. Rejected.
- **Standard pieces where they meet the guarantee, ours where nothing does (chosen).**

## Decision

1. **Each boundary's network** is a NetworkPolicy, default deny, enforced by the network plugin. The rule of ADR-0066
   stands; its mechanism changes.
2. **Hardening** is Pod Security at its restricted level: no privilege, no host namespace, no host path.
3. **Only signed, published images run.** Our signing check of ADR-0117 is the admission gate, until the community
   controller verifies our signatures; then it is revisited.
4. **Commands are contained by Landlock version 6.** Every machine runs Linux 6.12 or later, and joining refuses an
   older kernel with the reason.
5. **The machine is out of reach.** A host firewall, set from K3s's documented port list when a machine joins, closes
   its own ports and the NodePort range. NetworkPolicy egress rules refuse the cloud metadata address.
6. **Each guarantee has a test that runs on K3s**, in `tests/cluster/`. Nothing else is built on K3s until all pass.

## Consequences

### Positive
- Less of our own isolation code; standard pieces others maintain and audit.

### Negative
- Our signing check stays ours for now.

### Risks
- A network plugin that doesn't enforce NetworkPolicy would silently open every boundary. The tests prove enforcement on
  each install.
