---
created: 2026-12-13
description: From 0.2.0 until the platform is declared stable, a 0.x minor may remove or change anything without deprecating it first, and no code is kept for a protocol's previous major; peers on different majors are refused with which side to upgrade. An installation's data is still carried forward.
---

# ADR-0235: Until It Is Declared Stable, a Release May Break, and the Previous Major Is Not Kept

**Date:** 2026-12-13
**Status:** Accepted

## Context

adr-0136 keeps a protocol's previous major working for a whole major, and removes nothing that was not deprecated first. That
serves people who upgrade hq, a site, a host or the app at different times. The platform is early, its model is still changing,
and few installations exist. Each change of shape would carry a second copy of the old one, tests included, for nobody.

## Options considered

- **Keep adr-0136 as it is.** Every rename costs a deprecation, a compatibility layer and a later removal. Rejected for now.
- **An exception for each change.** Each would be argued again, and nobody outside could know what to expect. Rejected.
- **Restart the protocols at `1.0` again.** Two peers would both say `1.0` and not understand each other. Rejected.
- **Move the major and keep nothing for the one before (chosen).** The version still says truthfully who can talk.

## Decision

From `0.2.0` until the platform is declared stable:

- **A minor release may break.** Something may be removed, renamed or changed without a deprecation mark first.
- **The protocol's major still moves** with each break, and **no code is kept for the major before.** Two sides on different
  majors are refused, with the message that names the side to upgrade, rather than left to half-work.
- **A patch never breaks.** A breaking commit is still marked, and the release notes still say what to do.
- **An installation's data is still carried forward** by its migrations. This record does not touch that rule.

It ends when a later record declares the platform stable, at `1.0.0` at the latest. adr-0136 then applies in full again.

## What this binds

- The compatibility function, the snapshot test and the app's copy of the rule follow this while it holds.
- A break in the client protocol needs an app release beside the hq release; one in the site or host protocol needs every machine
  upgraded together.
- What the public reads about the platform says that releases may break.

## Consequences

### Positive

- A model that turns out wrong is replaced, with one shape of it in the code.
- A peer that can't work is told so, and what to upgrade.

### Negative

- Everyone upgrades every part at once when a protocol's major moves.

### Risks

- An app from a store can't be upgraded at the moment hq is. Accepted while few people use it; wider use of the app is a reason to
  end this early.

## References

- adr-0136, whose deprecation and one-major overlap this sets aside until then.
- [`versioning.md`](../architecture/versioning.md): the rule as it stands.

> **Acted on, and one exception.** *(annotated 2026-12-15)* By the unit of work
> [`2026-12-10-planning-experience`](../work/2026-12-10-planning-experience/plan.md): the client protocol at 2.0, with
> nothing kept for 1.x. **0.2.0 is installed fresh, the one exception to carrying an installation's data forward**
> (the owner's decision): nothing moves a site's files from 0.1's layout, so 0.1 is not upgraded to 0.2. From 0.2.0 on,
> every release carries an installation's data forward again, by its migrations, as this record says.

> **Added to.** *(annotated 2026-12-30)* [ADR-0251](adr-0251-a-release-is-upgraded-to-from-the-line-before-it.md) says from how far back
> an installation's data is carried forward: from the release line before.
