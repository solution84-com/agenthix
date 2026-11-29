---
created: 2026-11-25
description: A person's own model plan (their own Claude subscription) serves a call only in a conversation where its owner is the only person, homed in their own space. Once anyone else is in a conversation, its work runs on the organisation's providers, and a turn replying where others read never uses it.
---

# ADR-0218: A Person's Own Model Plan Serves Only a Conversation They Alone Are In

**Date:** 2026-11-25
**Status:** Accepted

## Context

adr-0139 lets a person's own Claude subscription serve only work in their own place. Every conversation now has a home,
which may be its starter's own space, and anyone can be added to it (adr-0208). A conversation homed in Sam's space,
with Mia in it, is still "Sam's own place", so the place check alone would let Sam's personal plan write answers Mia
reads. A personal plan is for private work.

## Options considered

- **Keep the place check alone.** Rejected: answers others read would run on one person's personal plan.
- **No personal plan in any conversation homed in a space.** Rejected: it would take the plan away from a person
  talking with their own agent alone, the case it exists for.
- **Serve any call whose result only that person reads.** Rejected: a private answer in a shared conversation, or
  their own-space worker there, still carries what other members wrote and other places' results, and that would
  travel through one person's own account. The test has to cover what a call is given, not only who reads the answer.
- **Serve only a conversation its owner alone is in (chosen).**

## Decision

**A person's own model plan serves a call only in a conversation where its owner is the only person** (agents aside),
homed in their own space: the work its turns hand to workers in that space (a subscription never pays for hq's own
calls, the lead's turns among them, which use an API). Once anyone else is in a conversation, its work runs on the
organisation's providers, billed as before to the home and the place and attributed to the person
each turn answers; a line in the conversation says so once. A turn replying in a comment's thread others see does not
use it either. Never in a project, as adr-0139 says.

## What this binds

- The resolver's check for a personal plan asks who is in the conversation and where the reply is shown, not only which
  place the call is for.
- Adding a person to a conversation changes how its next turn and its next worker resolve.
- Undoing it means other people's words, or answers they read, travelling on one person's own plan.

## Consequences

### Positive
- A personal plan never carries what someone else wrote and never writes what someone else reads.
- One rule to test: count the people in the conversation.

### Negative
- A person who adds a teammate to their chat may see its talk move to a different model or provider.
- A private answer in a shared conversation costs the home, not the person's own plan.

### Risks
- None beyond adr-0139's.

## References

- adr-0139 — one resolver; a person's own subscription serves only their own place. This record narrows that rule; it
  does not replace it.
- adr-0208 — every conversation has a home.
