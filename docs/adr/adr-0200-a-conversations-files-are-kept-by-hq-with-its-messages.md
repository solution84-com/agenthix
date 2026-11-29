---
created: 2026-11-25
description: A conversation is hq's concern, so its files (artefacts, attachments, Share snapshots) are kept by hq beside its records, in one conversation store on hq's disk, sealed at rest and served by hq's relay on a ticket that carries the key for what it names, whatever the home or the place their content came from. Who sees a file follows its record, as for messages; deleting a conversation is one step in hq.
---

# ADR-0200: A Conversation's Files Are Kept by hq With Its Messages

**Date:** 2026-11-25
**Status:** Accepted

## Context

A conversation has files of its own: artefacts an agent publishes, photos and files people add, and Share snapshots.
Anyone can be added to any conversation, and a home can be a person's own space (adr-0208). Keeping each file on the
site of the place its content came from would put files people share in a group on one person's site, tie them to a
home that can change hands, and spread one conversation over several sites with removals to track and show. Meanwhile
the messages carrying results from every place, restricted ones included, are rows in hq.

## Options considered

- **Each file with its source place, on that place's site**, in a protected `conversations/` folder there; a file
  with no source place on the home's site. First drafted this way. Rejected: a file someone adds in a chat homed in
  another person's space lands in that person's storage; a site that is down hides files whose messages still read.
- **With it, removal tracked per site:** hq records one outstanding removal per site holding a conversation's folder,
  retries until each confirms, and reconciles when a site connects. Rejected with the option above: with one store,
  deleting is one step in hq and nothing is left outstanding on a machine.
- **Files a conversation holds itself in hq, files from a place on that place's site.** Rejected: two rules for one
  conversation's files, and an artefact's home would depend on how it was made.
- **One store, hq's, for every file of a conversation (chosen).**
- **Keep the files unsealed, as hq's uploads are today.** Rejected: message bodies are sealed, and a backup of hq
  would then carry restricted places' artefacts in clear.

## Decision

**A conversation is hq's, so hq keeps its files beside its records**, in one conversation store on hq's own disk,
served by hq's relay under tickets (adr-0153), whatever the home and whatever place the content came from. **The files
are sealed at rest with hq's data key, as message bodies are**, so a backup carries ciphertext; a ticket carries the
key for the files it names, and hq's relay is given the conversation store and the upload folders it
already serves, each read-only, and nothing else of hq's storage. No site
holds a conversation's files, and no container reaches the store; only hq writes it, always as new files from bytes it
received.

**Where a file is kept decides nothing about who sees it.** Every list, open, ticket and copy starts from the file's
record and is filtered for the viewer like the conversation's messages (adr-0206).

**Deleting is one step in hq**: rows first, then files, retried until gone; hq's daily job removes any folder in its
store with no record. No site removes or reconciles conversation files. Deleting a place, or erasing a person's own
space, deletes every conversation file and record sourced from it in the same step.

**No object store yet.** If hq's storage must grow, an S3-compatible store can sit behind hq's store, by a record of
its own; every read and write already goes through hq.

## What this binds

- Every path that writes or reads a conversation's file goes through hq's store, never a place's folder.
- No conversation file rests unsealed, and hq's relay opens nothing a ticket does not name; paths come from ids alone.
- Workers reach conversation files only through tools: publishing streams to hq, copying streams from hq into a place.
- Undoing it means files spread over sites again, with per-site removal and access tied to where files sit.

## Consequences

### Positive
- Membership decides who gets what in one place; a home changing hands or a site going down moves or hides nothing.
- Deleting a conversation needs no site, and no removal is left outstanding on a machine.

### Negative
- hq's disk holds every conversation's files: hq's machine needs room and backups for them.
- Content from a restricted place now sits on hq's disk as files, not only as messages, sealed as they are.
- hq's relay unseals each file it serves, with a key per ticket.

### Risks
- hq's disk fills. Accepted: it is counted and warned about, retention can be turned on, and an object store can be
  added behind hq's store.

## References

- adr-0153 — tickets and relays; adr-0042 — hq is the organisation's own.
- adr-0206 — every record carries its source place; adr-0208 — every conversation has a home; adr-0201 — artefacts.
- The design: [the unit's storage spec](../work/2026-11-23-companion-collaboration/spec/storage.md),
  sections 1 to 6.
