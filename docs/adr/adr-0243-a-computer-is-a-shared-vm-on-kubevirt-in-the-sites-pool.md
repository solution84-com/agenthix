---
created: 2026-12-22
description: A Computer is an isolated Linux VM on KubeVirt, scheduled in the Site's pool with runs on machines with KVM. Computers are on by default, with a per-machine switch, runs go first, and a Computer is never evicted. In 0.3 every Computer is Shared, reaches the project only through its Site, and returns work only by Git push. The agent stays on the Site and works on the Computer, which it controls fully, through platform tools the gate checks.
---

# ADR-0243: A Computer Is a Shared VM on KubeVirt, in the Site's Pool

**Date:** 2026-12-22
**Status:** Accepted

## Context

Agents need a machine of their own to build, run and test an app. The first approach to Computers placed them as VMs by
hq on machines of their own, with a local backend without Kubernetes and an optional cluster backend. With Sites on K3s
([ADR-0240](adr-0240-a-site-is-one-or-more-linux-machines-run-as-one-k3s-cluster.md)), that is two schedulers and two
backends.

## Options considered

- **gVisor or another sandboxed container.** It has no Landlock and no Docker inside, which rules it out for Computers.
  Rejected.
- **Kata Containers.** It isn't a full machine, and the spike ran KubeVirt. Rejected for now.
- **Machines kept for Computers.** Reserving machines wastes them. Rejected.
- **KubeVirt in the Site's pool (chosen).**

And for where the agent runs:

- **In the Computer**, in a restricted container there. Its model login and run token would then be in a machine that
  others share and that runs whatever an app installs, and the gate would have to be reached from inside it. Rejected.
- **On the Site, working on the Computer through tools (chosen).** Everything that guards a run stays where it is.

## Decision

1. **A Computer is always an isolated VM**, even on a person's own machine. No Computer runs as a container on a shared
   kernel.
2. **It runs on KubeVirt**, on any machine of the Site with KVM. Computers are on by default there, and a fleet admin
   can switch them off for a machine. On a machine that is itself a virtual machine, where a Computer is slow, they are off
   until a fleet admin switches them on.
   > *(Annotated 2026-12-26.)* **Amended by
   > [ADR-0249](adr-0249-a-macs-computers-are-started-by-a-helper-on-the-mac.md), for an internal
   > alpha only.** On a maintainer's Mac a helper starts Computers through macOS instead of KubeVirt. No installation has it.
3. **One pool with runs.** The Site's scheduler places Computers like runs. When the pool is tight, runs go first. A
   running Computer is never moved or evicted.
   > *(Annotated 2026-12-26.)* Never moved, and never ended to make room for other work. Only when a machine has less than
   > 1% of its disk free does Kubernetes end what has the lowest priority first, and that is a Computer.
4. **In 0.3 every Computer is Shared:** it belongs to one project, which its members and agents join.
5. **Starting or joining one is a platform tool**, set to Always, Ask or Never like any other.
6. **Work in and out only through the Site.** The project is cloned from Agenthix, and work returns only by Git push
   under the push rules. Nothing is mounted or synced.
7. **Every start is a fresh VM**, which dials out and listens for nothing. It makes a secret of its own as it enters, and
   holds no secret of the project's, no model key and no run token.

   > *(Annotated 2026-12-24.)* **Amended by [adr-0246](adr-0246-a-computer-is-given-an-environment-only-where-a-project-admin-said-so.md) — the project's secrets only.** A Computer is given one
   > environment's values where a project admin turned that on. It still holds no model key and no run token.

8. **The agent stays on the Site.** Its harness, model login and run token are in its own container there, as for any
   run. It works on the Computer through Agenthix's tools, the same for every harness, and the Site's gate decides each
   call.
9. **The agent controls the Computer fully**, root and Docker included. The VM is the boundary, and nothing inside it is
   relied on to be one. Each piece of work has a folder and a branch of its own there, for order and not for secrecy.

## Consequences

### Positive
- One scheduler, one backend, one pool.
- A run in a Computer is guarded, stopped, recorded and paid for as any other, with no second way to do it.
- An agent can build what a developer can, a product that needs Docker included.

### Negative
- Computers need machines with KVM. A VPS often has none.
- Each call makes a trip between the Site and the Computer. Between two machines of one network that is milliseconds.
- What is on a Computer is read by its agents, and so reaches their model provider, the Computer's own credential
  included. The tools replace that credential in what they answer, as far as they can recognise it.

### Risks
- A taken-over Site could start Computers up to its room. Limits per project and per organisation bound how many.
