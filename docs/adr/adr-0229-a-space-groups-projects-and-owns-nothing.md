---
created: 2026-12-03
description: A space groups an organisation's projects by department, product line or person, and owns nothing. The project stays the trust boundary, a run never acts as a space, and a space role gives nothing inside any project.
---

# ADR-0229: A Space Groups Projects and Owns Nothing; the Project Stays the Trust Boundary

**Date:** 2026-12-03
**Status:** Accepted

## Context

A project is both the trust boundary (its storage, credentials, agents in reach, how conversations route, and who may
act, adr-0060, adr-0079) and the unit people plan in. One record carrying both means a product line's project
collects everything, and an organisation can't say which projects are a department's. People also need a place
work is listed under ("Finance") that is bigger than one project.

## Options considered

- **A department as the trust boundary.** One boundary per department, fewer asks across projects. Rejected: an
  agent drafting a budget memo would reach payroll and the audit, and storage, authority, credentials, memory and
  routing would all have to be rebuilt around a bigger boundary.
- **No change.** Rejected: "project" keeps meaning two things, and time-bound work can't be planned as its own
  project without losing the department it belongs to.
- **A space groups projects and owns nothing; the project stays the boundary.** Chosen. It follows a pattern hq
  already has: a person owns their personal projects without becoming a boundary themselves.

## Decision

**A space groups projects. Every project is in exactly one space.** A team space is made by an org admin; each person
has one person space, made with their account, holding their personal projects.

**A space owns nothing a project owns.** No storage, credentials, agents, services, requests or work of its own. Its
lists (its projects, and later the services and requests of its projects) are views of its projects.

**The project stays the trust boundary, unchanged.** A run never acts as a space: in a team space's project it acts as
that project, in a person space as the person.

**A space role counts in no project.** A space admin manages the space's description and people and creates its
projects; inside an existing project only that project's admins act. A space admin or member gains no read, act or
admin right in any project, and a private project is never named or counted to anyone outside it, with two accepted
exceptions: a conversation's members see its home project's name, and org admins see how many projects run on a site
and an agent's usage totals, personal spend included. Org admins are
the fail-safe: they see that every project exists, never its work, and may take one over as its admin, visibly,
recorded and announced to its members; removing a person always hands each project they were last admin of to a
next admin.

> *(Annotated 2026-12-13.)* **Amended by adr-0232.** The three levels keep their names and now say who sees a project's tasks without
> being added. None of them lets a person join.

**Visibility is the project's.** A project is private, open to its space, or open to the organisation (adr-0099's
"open" with a narrower audience). Every team space is listed to everyone in the organisation; what each viewer sees
inside it follows from the projects they can see.

## What this binds

- Every rule that reads a project's trust (`personalOwnerId`, `personalSpace`, membership) keeps reading it; `spaceId`
  is added beside it and never decides access.
- No check may grant a project read, act or admin from a space role.
- Every list that names spaces or a space's projects goes through one function that applies the visible-projects
  filter for the viewer.
- "Open" is tested through one shared check; privacy is tested as "is private", never as "is not open".
- Only an org admin moves a project between spaces, and personal projects never move.

## Consequences

### Positive
- Departments, product lines and people each have a place, and a project can be a real project with an end.
- Isolation is exactly as strong as today.

### Negative
- A new record and an upgrade that moves every project.
- Members lose the right to create projects anywhere; only a space's admins create its projects.
- A leader who wants to see a project must be added to it.

### Risks
- A space admin may expect to see "their" department's private projects. The screens say, where space roles are
  managed, that being in a space opens no project.
- A delegated project admin outside the space, as its only admin, can't be overruled by the space's admins: an org
  admin manages people only in projects they can see. Acceptable while delegation is rare; revisit if projects are
  stranded.

## Implementation notes

Built by the unit of work [`2026-11-29-spaces`](../work/2026-11-29-spaces/plan.md) (2026-12-04): `Space`, `SpaceMember`
and `ProjectChange` beside the project's own trust columns, every project placed in General or its owner's person
space by the upgrade; one check of "open" (`isOpenTo` and its filter form, `hq/src/projects/openTo.ts`, kept the only
one by a repository test); one builder of every view of a space (`hq/src/spaces/spaceView.ts`); the space's gate on
every way a person creates a project, the agent tool included (`hq/src/spaces/projectCreateGate.ts`); the org admin's
facts, take-over and Remove's hand-over; dates, Close and Reopen; and moving a project. It amended adr-0062, adr-0099
and adr-0100 in place. How it fits together: [spaces](../concepts/projects/spaces.md) and
[identity and trust](../architecture/identity-and-trust.md).
