---
name: Units of Work
description: What a unit of work is, and what its folder holds.
created: 2026-08-25
updated: 2026-12-22
---

# Units of Work

One folder per unit of work. A unit is an **initiative**, an **operational item**, or a
**QA audit** — its slug says which.

**A unit holds everything about one piece of work** — its design spec, its plan, and the
output of its phases. Designing is the work, so the spec is the unit's first output rather
than a contract handed to it from outside.

**What precedes a unit is a proposal**, not a spec. A proposal asks *should we*, is decided,
and once accepted is queued like anything else.

**`execution/` is gitignored by choice.** The plan carries the phase log, so what was done,
reverted and rescoped is committed; what is ignored is working detail nobody re-reads.

**Older units hold a spec and nothing else.** They predate the current model: their execution
plans were never committed, so the spec is the whole of what survives — which is the correct
shape for them, not a gap.

**The folders are the list.** Each is named with the date its work began, so this directory, read in order, is the
history; a unit's state is in its plan, where it has one.
