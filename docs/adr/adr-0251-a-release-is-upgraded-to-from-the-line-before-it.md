---
created: 2026-12-30
description: Until the platform is declared stable, a release is upgraded to from the release line before it, 0.4 from 0.3. What only an older line needed is removed in the release after, and an upgrade that skips a line is refused before anything changes. Database migrations are never removed.
---

# ADR-0251: A Release Is Upgraded To From the Line Before It

**Date:** 2026-12-30
**Status:** Accepted

## Context

A release carries code that only an older installation needs: 0.3 can still run a Linux site in Docker, because 0.2 did.
[ADR-0235](adr-0235-until-it-is-declared-stable-a-release-may-break-and-the-previous-major-is-not-kept.md) says that a release
may break and that data is carried forward. It doesn't say from how far back, so nobody could say when such code may go.

## Options considered

- **Keep it for as long as it does no harm.** Every change must then be made and tested for each older shape too, and an
  upgrade across several lines is promised that nobody tests. Rejected.
- **Decide each time.** Each removal would be argued again, and people could not plan their upgrades. Rejected.
- **One line back (chosen).** It is the upgrade every release already tests.

## Decision

Until the platform is declared stable:

- **A release is upgraded to from the release line before it**: 0.4 from any 0.3, 0.5 from any 0.4.
- **What only an older line needed is removed in the release after.** 0.3 carries what 0.2 needs, and 0.4 removes it.
- **From 0.4 on, an upgrade that skips a line is refused** before anything changes, and the refusal says which version to go
  to first.
- **Database migrations are never removed.** A new installation runs them all.

## Consequences

- Someone several lines behind upgrades in steps, one line at a time.
- Each release has a known list of code to remove, and one upgrade path to prove.
- 0.3 itself doesn't refuse a skipped line. The refusal has to be built before 0.4 removes anything.

## References

- [`versioning.md`](../architecture/versioning.md): the rule as it stands.
