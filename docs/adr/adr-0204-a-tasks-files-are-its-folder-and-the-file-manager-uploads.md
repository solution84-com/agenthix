---
created: 2026-11-25
description: A task has one place for its files, its own folder under the project's `container/`, where its runs already work. Task attachments on hq's own disk go, with their table and the agent's text-only attach tool (after its deprecation); a person adds files with Upload in the file manager, into any folder they may work in, written by the site's checked write. hq's own disk keeps only what no run needs, plus the files with no source place of conversations that have no home.
---

# ADR-0204: A Task's Files Are Its Folder, and the File Manager Uploads

**Date:** 2026-11-25
**Status:** Accepted

## Context

A task's files are in two places. Its runs work in the task's folder on the project's site, which is the task page's
Files tab. A person's attachments to the task are rows in hq with the files on hq's own disk, which a run cannot read:
it sees only their names. An agent hands a file back through a separate tool that takes text only. Attachments also
carry labels the folder does not have, and are named in messages by a form of their own.

## Options considered

- **Keep two stores** (today). Rejected: the person's file is exactly what the run needs and cannot reach, and every
  screen and tool has to know both, with hq's disk holding files a run needs.
- **One store, the task's folder, with Upload in the file manager (chosen).**

## Decision

**A task's files are its folder**, under its project's (or a person's own space's) `container/` (adr-0199). Task
attachments go: their table, their store on hq's disk, their labels and their own naming. **Upload**, and dropping
files, in the file manager writes into the folder a person is looking at, for any folder of a place they may work in
(a task's folder, the place's Files, a workspace). hq checks their right to work there and streams the file; the site
writes it with its checked write, since agents can write these folders (adr-0173), and never overwrites. An agent hands
a file over by writing it in the task's folder and naming it in a message; its old text-only tool is deprecated before
it is removed.

**What hq's own disk keeps** is what no run needs (pictures, covers, the voice cache, library skill sources) and every
conversation's files, in its conversation store (adr-0200). Task attachments are not among them.

## What this binds

- No new feature stores a task's or a place's working files on hq's disk.
- Every upload into a place goes through hq's check and the site's checked write; there is no second upload path.
- Deleting a task removes its folder, and nothing else holds its files.
- Undoing it means a second store for task files, again out of the runs' reach.

## Consequences

### Positive
- A run reads a person's file directly, of any type; an agent returns files of any type.
- One upload path for every folder of a place, not only tasks.

### Negative
- Labels on files are gone; the folder or the file's name says what a file is.
- Dropping the table is a breaking migration, and today's task attachments are not carried into 0.2.

### Risks
- A file uploaded into a task's folder can be changed by any agent in the project. Accepted: that is what a project
  shares (adr-0079), as for every file in the place.

## References

- adr-0199 — the `container/` half of a place's folder; adr-0173 — the checked write.
- adr-0200 — what hq's own disk holds for conversations; adr-0203 — conversation attachments.
- adr-0079, adr-0114.
- The design: [the unit's attachments spec](../work/2026-11-23-companion-collaboration/spec/attachments.md),
  section 10.
