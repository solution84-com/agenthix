---
created: 2026-11-25
description: A place's folder has two halves. `container/` is what every container of the owner mounts, read-write, at the same path inside the container as before; everything beside it (knowledge, each repository's main) is protected by never being mounted. Whatever the site copies out of an agent-writable folder into a protected one is read only by the walk that follows no symbolic link, or streamed from inside the container. Amends ADR-0173's Decision.
---

# ADR-0199: A Run Mounts Its Owner's `container/` Folder, Never the Owner's Folder

**Date:** 2026-11-25
**Status:** Accepted

> *(Annotated 2026-12-22.)* **Amended by [adr-0242](adr-0242-each-project-has-a-home-machine-and-overflow-runs-mount-its-files.md) — overflow runs only.** One mounts its own copy, not the
> project's `container/` folder.

## Context

A run mounts its owner's folder whole, and Docker cannot leave a subfolder out of a bind. So everything only the
platform may write had to live outside the owner's folder: knowledge in its own tree, each repository's `main` in the
site-only code space (adr-0173). One owner was several folders, each with its own path rules. Conversations now need a
protected place of their own as well, for what was shown or sent, and a third tree outside the owner would repeat the
pattern again.

## Options considered

- **Keep mounting the owner's folder whole, with protected things outside it.** Rejected: every new protected kind of
  data needs another tree outside its owner, and removing or moving an owner means finding all of them.
- **Mount the owner's folder and leave the protected subfolders out of the bind.** Not possible: Docker binds a folder
  with everything under it, and cannot leave a subfolder out.
- **Mount per item** (each workspace, task, member folder). Rejected: every new item would change a container's mounts
  and need it recreated, and the mount set would stop being a function of the owner alone (adr-0074).
- **Split the owner's folder into a writable half that is mounted and a protected half that is not (chosen).**

## Decision

**A place's folder is never mounted. Its `container/` subfolder is the one storage bind** every container of that
owner gets, read-write (read-only for a run that only reads), at the same path inside the container as before, so
agents and harness sessions see nothing move. **Everything beside `container/` is protected by not being mounted**:
knowledge and each repository's `main`. A conversation's files are not on a site at all: hq keeps them
(adr-0200). Each `main` is still bound read-only over its workspace, as before. A new folder's place is a security
decision: beside `container/` it is protected by default, inside it writable by every container of the owner.

**Copying in.** Wherever the site takes files from a folder an agent can write into a protected place, or files sent
in from outside it, the source is untrusted. The site reads it only through the walk that opens one folder at a time and
follows no symbolic link, or by streaming from inside the container; it refuses a symbolic link, a file with more than
one hard link, or a path that leaves the folder; a copy that meets one refused entry writes nothing; and it writes new
files into the protected place, never renaming or hard-linking a source file there.

## What this binds

- No container is ever given a place's folder itself, or anything beside `container/` except each `main`, read-only.
  This includes containers the site runs for part of the work, such as the commit helper or a workflow step.
- Mounts are per folder, never per item: adding a workspace, task or member folder changes no
  container's mounts. The run's private scratch folder is the one extra bind, and holds nothing of the owner's.
- Every new reader of agent-writable files that feeds a protected place uses the walk or a stream, and the four rules
  above.
- Undoing it means moving protected data back out of its owner, or mounting it where agents can write it.

## Consequences

### Positive
- One owner is one folder again; removing a place is removing one folder.
- adr-0173's rule is met by the folder's shape: a path to anything protected runs only through folders no container
  can change.

### Negative
- Stored files change shape, so 0.2 is a breaking change for them; installations from 0.1 are installed again.

### Risks
- A folder later added in the wrong half is exposed, or locked away from agents. Accepted: the default beside
  `container/` is protected, and a test inspects every container's binds.

## References

- adr-0173 — its rule stands; its Decision's arrangement now reads `container/` (section supersession).
- adr-0074 — the mount set is a function of the owner; container paths unchanged.
- adr-0079, adr-0150 (knowledge is still never mounted), adr-0168.
- The design: [the unit's storage spec](../work/2026-11-23-companion-collaboration/spec/storage.md),
  sections 7 to 10.
