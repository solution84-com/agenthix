---
created: 2026-12-19
description: Until 1.0.0, a patch may add a small feature and a database migration that only adds, beside fixes. It never removes, narrows, rewrites or breaks anything, and moves no flag forward. Such a patch may be cut from main while main holds nothing a patch may not carry. From 1.0.0 a feature waits for a minor release. Replaces the line of ADR-0146 that a patch holds fixes only and no migration, and what ADR-0194 says a patch's branch is cut from and carries.
---

# ADR-0239: Until 1.0.0, a Patch May Add

**Date:** 2026-12-19
**Status:** Accepted

## Context

ADR-0146 said a patch holds fixes only, and no database migration. Before `1.0.0` a minor is where breaking changes go
([ADR-0235](adr-0235-until-it-is-declared-stable-a-release-may-break-and-the-previous-major-is-not-kept.md)), and takes
weeks of work. So a small addition that breaks nothing, and is ready, waited for a release it had nothing to do with.

Semantic versioning leaves `0.x` open: anything may change in any release. What people rely on from a patch here is
narrower and worth keeping: that nothing they have stops working. Patches also apply by themselves, so it has to be
checked, not promised.

## Options considered

- **Fixes only, as before.** Simple to say, but an addition waits for an unrelated breaking release. Rejected.
- **An exception each time.** The rule would say one thing and the releases another. Rejected.
- **A patch may add, and never break (chosen)**, until `1.0.0`.

## Decision

1. **Until `1.0.0`, a patch may carry**, beside fixes, a small feature, and a database migration that only adds: a table,
   a column that is optional or has a default, an index, a check that every existing row passes.
2. **It never removes, narrows, rewrites or breaks anything**, and it never moves a flag forward
   ([ADR-0236](adr-0236-a-flag-is-in-development-or-in-preview-and-going-live-removes-it.md)).
3. **Such a patch may be cut from `main`** while `main` holds nothing since the release before it that a patch may not
   carry. Otherwise it is cut from that release's tag, as [ADR-0194](adr-0194-every-release-is-prepared-and-cut-on-its-own-release-branch.md)
   says. Its branch then takes fixes only, like any release's.
4. **From `1.0.0`, a feature waits for a minor release**, and a patch holds fixes only again, with no migration.

## What this binds

- Work that breaks anything stays off `main` while a patch is to be cut from it.
- The words for a patch, in the guide and on every screen, say that it fixes or adds, and breaks nothing.

## Consequences

### Positive
- A small addition ships when it is ready.

### Negative
- An installation that applies patches by itself may have something new after one. It can turn that off.

### Risks
- An addition is less tried than a fix. Release refuses any break it finds in a patch, a migration that drops or narrows
  among them; the migration check proves that no row is lost; and an automatic update is backed up first, and goes back by
  itself if it doesn't come up healthy.
