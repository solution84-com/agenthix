---
created: 2026-11-25
description: A photo or file a person adds to a message is an attachment of the conversation — a record in hq and a file in the conversation's protected folder — kept exactly as sent and named in the message by id. It replaces writing uploads into the place's shared files. No single attachment is deleted once sent; it goes with its conversation. An agent or a person makes a place's own copy only by an explicit copy naming where.
---

# ADR-0203: A Person's Photos and Files Belong to the Conversation, Named by Id

**Date:** 2026-11-25
**Status:** Accepted

## Context

A person adds a photo or file to a message so an agent can see what they mean. Today it is written into the
conversation's place as an ordinary file of the place, in a shared folder: everyone in the place reads it, any agent
can change it, the message points at it by name (so it can end up pointing at other bytes, or at nothing), and it
outlives the conversation that gave it meaning. Adding one also requires being able to work in the place.

## Options considered

- **Keep writing uploads into the place's shared folder, named by file name** (today). Rejected for the reasons above:
  what was sent can change, and access follows the place rather than the conversation.
- **Let a person delete a single attachment after sending.** Rejected: a message others have read, and that agents have
  answered, would lose what it referred to; the conversation's delete and the organisation's retention setting cover
  removal.
- **An attachment of the conversation, kept as sent, named by id (chosen).**

## Decision

**A person's photos and files are the conversation's.** Each is a record in hq and a file in the conversation's
protected folder, in hq's conversation store (adr-0200). **The message carries attachment ids**, and its record holds the name,
kind and size, so there is one source of truth and two files with one name never meet.

**Kept exactly as sent.** Nothing an agent can write reaches an attachment, and no agent tool changes or deletes one.
Its kind is read from its bytes, never from its name. Adding one needs only the right to speak in the conversation
(and, in a place's channel, to read that place), not to work in the place.

**No single delete.** An attachment lives as long as its conversation: archived with it, deleted with it, and removed
earlier only by the organisation's retention setting, off by default.

**A place gets its own copy only by an explicit act.** A person's Copy to…, or an agent's copy tool naming a
destination in its own place, under the conversation's copy rule; the copy is then the place's ordinary file. A
turn's pictures still go to the model from hq, read by the record.

## What this binds

- No message refers to an attachment by name or path; any new client reads attachments by id.
- Any new way of adding a file to a conversation makes an attachment, not a file of a place.
- No tool or screen deletes or replaces a single sent attachment.
- Undoing it means files people sent becoming changeable again, or outliving their conversation.

## Consequences

### Positive
- What a person sent stays what they sent; a comment on it never finds the file changed.
- A private conversation's files are no longer read by everyone in the place.

### Negative
- An agent that needs to work on a file (a script over a table) must copy it into its place first.
- A person who sent the wrong file cannot remove it alone; deleting the conversation is the only way.

### Risks
- A sensitive file sent by mistake stays until the conversation goes. Accepted for now; a person erasing their own
  attachment is left for later.

## References

- adr-0200 — where conversation files are kept; adr-0153 — how they open.
- adr-0060, adr-0095 — whose authority a copy carries; adr-0100 — erasing a person.
- The design: [the unit's attachments spec](../work/2026-11-23-companion-collaboration/spec/attachments.md),
  sections 1 to 9.
