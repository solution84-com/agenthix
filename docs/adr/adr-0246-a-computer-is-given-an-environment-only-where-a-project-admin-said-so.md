---
created: 2026-12-24
description: A place's secrets and variables are kept in environments. A workflow names the one it uses, as part of what is approved. A Computer is given one, in plain, only where a project admin turned that on after typing their password again.
---

# ADR-0246: A Computer Is Given an Environment Only Where a Project Admin Said So

**Date:** 2026-12-24
**Status:** Accepted

Amends [ADR-0243](adr-0243-a-computer-is-a-shared-vm-on-kubevirt-in-the-sites-pool.md), decision 7, which had a Computer
hold no secret of the project's. Makes one exception to
[ADR-0147](adr-0147-a-secret-is-used-only-by-a-workflow-a-person-approved-run-by-the-platform.md): a Computer isn't an
agent's container, but agents control it.

## Context

An app needs settings to run: a database's password, a provider's test key. In a Computer the app is code that agents
keep changing, and it must hold the real values. Without them most apps don't start there.

## Options considered

- **No secrets in a Computer.** Safe, and most real apps don't run. Rejected.
- **An approved workflow hands them over, as for a live preview.** The approval covers a script, while what reads the
  values afterwards is code nobody approved. It would look like a protection and be none. Rejected.
- **The values stay outside, and a proxy adds them to requests.** It works for some HTTP services and not for a database
  or a signing key, and an agent can still use what it can't read. Rejected for now.
- **Mark each secret as one Computers may have.** A new secret has to be remembered each time, and one app's settings are
  spread over many marks. Rejected.
- **Environments, one of which a person lets Computers have (chosen).**

## Decision

1. **Secrets and variables are kept in environments** that a place names. What was there before is in Default.
2. **A workflow names one**, as part of its approved version. A name missing there is never taken from another.
3. **A switch on each environment, *Computers may use this environment*,** is off until a project admin turns it on,
   after a warning, by typing their password again. A sign-in through Agenthix Cloud doesn't count, since it may come
   back without asking the person anything. Turning it off needs no password.
4. **A Computer has one such environment or none.** hq reads the switch as the Computer enters. There is no other way for
   it to be given a value.
5. **The values are in plain there**, for every command. Nothing is said to hide them from agents.

## Consequences

### Positive
- Real apps run in a Computer, and Production stays out of it unless a person decides otherwise.
- One environment serves workflows and Computers, so a value is kept once.

### Negative
- What is in a marked environment is known to its agents, to their model provider when they read it, and to everyone who
  works in the project. Turning the switch off takes nothing back. Only replacing the values where they were issued does.
- A running Computer keeps old values until it is released and another is started.

### Risks
- An admin marks Production. The warning, the password and the name shown beside the switch are what stands against it.
