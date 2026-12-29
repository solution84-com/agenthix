---
name: Proving isolation on K3s
description: Today's isolation guarantees, each restated for K3s with the piece that enforces it and the test that proves it. This is phase 1's gate.
created: 2026-12-22
---

# Proving isolation on K3s

Nothing else in this unit is built until every row passes. If one can't, the choice of K3s is reopened with the owner.

| # | Guarantee today | On K3s | Proved by |
|---|---|---|---|
| I1 | A container reaches only its Site, over a private network per boundary (ADR-0066) | NetworkPolicy per boundary, enforced by the network plugin. Default deny, then only the Site's endpoints | A container probes another boundary's container, another machine's services and the Site's other ports, and is refused |
| I2 | One boundary per container, hardened | Pod Security at its restricted level, with no privilege, host namespace or host path | Pods that ask for any of those are refused at admission |
| I3 | Only signed, published images run (ADR-0117) | **Our own signing check, as the admission gate.** The community admission controller (Sigstore policy-controller 0.15.1) can't verify our cosign version 3 signatures, so it isn't used until it can | An unsigned image and a tampered one are refused. A signed one runs |
| I4 | Commands are contained (Landlock) | Landlock version 6 inside each container. Every machine runs Linux 6.12 or later (R7) | A command writes outside its allowed paths and is refused. A machine with an older kernel is refused at join |
| I5 | The machine's own ports are out of reach | A host firewall on every machine, set from K3s's documented port list when the machine joins | A container probes the machine's SSH and database ports, and is refused |
| I6 | Ports other containers publish are out of reach | **The NodePort gap closed.** K3s's NodePort range answers on every machine by default; the spike found it reachable. It is closed, or bound to the private address | A container probes a NodePort service on its own and another machine, and is refused |
| I7 | The cloud metadata address is out of reach | NetworkPolicy egress rules, or the network plugin's cluster-wide policy | A container asks the metadata address, and is refused |
| I8 | A Computer reaches only its relay and the open internet, never hq's or a Site's ports, the machine's services or another Computer | NetworkPolicy on the VM's pod, plus the firewall | A Computer probes each, and is refused |
| I9 | One machine at a time writes a Git working tree (R3) | The Site's record of which machine holds each tree | A run on another machine asks for a held tree, and is refused |
| I10 | Nothing outside a container acts on a path a container can change (ADR-0173) | The same rule, checked over the network mount | A symlink planted in a copy is not followed when its work returns |

The suite runs in CI where it can, and on the maintainers' machines before a release where it can't (KVM, several machines).
