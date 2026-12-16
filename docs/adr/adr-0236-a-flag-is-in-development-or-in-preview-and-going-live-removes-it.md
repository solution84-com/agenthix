---
created: 2026-12-16
description: A feature flag has two stages. In development is being built and likely to break; it is off in production and cannot be switched on there. Preview is stable enough to try early; it is off in production until the organisation's admin switches it on. Going live removes the flag, with no switch to turn the feature off. In a development build only, a developer's DEV_FEATURES switches the flags it names on, over the organisation's switch. A failing test of a feature in development is reported and never blocks; a flag reaches preview only with all its own tests passing. Supersedes ADR-0172.
---

# ADR-0236: A Flag Is in Development or in Preview, and Going Live Removes It

**Date:** 2026-12-16
**Status:** Accepted

## Context

adr-0172 gave a flag four stages: experimental, preview, beta and released. Preview meant a feature waiting on
something outside it, beta a feature an organisation could choose, and released a feature that was on but could be
switched off until the next minor release, with a release check that refused a version while such a flag was overdue.
Four stages were more than the product needs, two of them overlapped (preview and beta), and a switch to turn off a
feature that went live is a way out we should not need: a feature goes live when we are confident in it.

adr-0172 also allowed no switch but the organisation's. With every flag off by default in development, a developer
would have to switch a feature on again on the *Features* screen after every fresh database, and the host service,
which takes no switches from hq, would have no way to switch one on at all.

## Options considered

- **Keep the four stages.** Rejected: preview and beta differ only in who may switch them, and the released stage
  keeps an off path and its tests alive for a minor release.
- **Keep a switch-off period after going live.** Rejected: it says we are not confident in what we released.
- **Only the organisation's switch, in development too.** Rejected: it costs a developer a step per fresh database,
  and leaves the host service with no switch.
- **A developer's setting that can also switch flags off.** Rejected: switching a feature off is what tests and the
  *Features* screen are for; a setting that only switches on cannot hide a feature that ships.
- **Two stages, going live removes the flag, and a developer's list of flags to switch on (chosen).**

## Decision

**A flag is at one of two stages**, in the one list in `@agenthix/core`:

- **In development** (`development`): being built, and likely to break. Off in production, and cannot be switched on
  there. Off in a development build unless a developer switches it on.
- **Preview** (`preview`): stable enough to try early. Off in production until the **organisation's admin** switches it
  on for the whole organisation, and it can be switched off again. On in a development build unless a developer
  switches it off.

**Going live removes the flag**, with the feature left on. There is no stage after preview and no switch to turn a live
feature off. Only a minor or major release moves a flag forward (to preview, or live); a patch may move one back.

**`DEV_FEATURES`**, a comma-separated list of flag names, switches those flags on **in a development build only**
(`NODE_ENV` exactly `development`). A test run ignores it, so a developer's settings never change a test's result, and
production never reads it. It only switches on, and names that are not listed flags are ignored. It wins over the
organisation's switch: the development *Features* screen shows such a flag as set by it, with its switch disabled. hq
merges it into the switches it checks and sends its sites, at one point, so a site needs no setting of its own; the
host service reads its own.

Every test runs as shipped, every flag off. **A failing test of a feature in development is reported and never
blocks**; at preview it blocks like any other, so **a flag reaches preview only with all its own tests passing**. While
some flag is at preview, the pull request checks and the full regression run the browser and cross-app suites once
more with every flag at preview switched on (the Preview pass).

Everything else adr-0172 decided stands: one rule in core (`isFeatureOn`), the organisation's switches stored on its
record in hq and sent to its sites, a site applying the same rule with hq's switches, and anything not plainly a
development build counting as production.

## What this binds

- A flag names `development` or `preview`; there is no other stage.
- In production a switch can turn on a preview flag, and nothing else; `DEV_FEATURES` is never read there.
- A setting of a machine switches a flag only through `DEV_FEATURES`, only in a development build, and only on. This
  overturns adr-0172's rule that no flag is switched by an environment setting, for development builds alone.
- A feature that goes live has its flag, its gates and its off-path tests removed in the same release.
- The words on screen are *In development* and *Preview*.

## Consequences

### Positive
- One fewer decision per flag, and no release check for flags left behind.
- No CI run proves the same thing twice: with no flag at preview, the suites run once.
- A developer's features in development stay on across fresh databases, on hq, its sites and the host service.

### Negative
- A feature that goes live and misbehaves can only be fixed or moved back by a release, not switched off.
- Moving the six flags that existed to development turns `cloud`, `usageBilling` and `marketplace` off by default in a
  development build, until a developer names them in `DEV_FEATURES`.

### Risks
- Going live too early, without the way out. The stage before it, preview, is where confidence is earned.
- A development stack that kept a developer's `DEV_FEATURES` would test something other than what ships; the test
  stacks start hq with it blank.

## References

Supersedes adr-0172. adr-0042 (hq is the organisation's own), adr-0189 (Agenthix Cloud behind its flag, which it
places at preview: the flag is in development from this record on).
