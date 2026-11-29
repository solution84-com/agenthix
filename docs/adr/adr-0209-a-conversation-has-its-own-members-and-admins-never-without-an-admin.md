---
created: 2026-11-25
description: A conversation belongs to its members, not its opener. Its opener is its first admin, admins promote others, and only admins remove people or delete it; when the last admin goes, the longest-standing eligible member becomes admin. Conversation admins are not project admins, and agents are never admins. A task's conversation and an agent conversation derive their membership. Supersedes ADR-0041's remaining owner-only content rule.
---

# ADR-0209: A Conversation Has Its Own Members and Admins, Never Without an Admin

**Date:** 2026-11-25
**Status:** Accepted

## Context

A conversation was its opener's: only they read it, for every role, administrators included (adr-0041, adr-0077).
A task's thread was the exception: its project's members read and speak in it (adr-0127). Once people add each other
to a conversation, someone has to decide who stays, what it is called and whether it is deleted, and that decision
must survive the opener leaving or losing access. It also has to be clear who has no say: a conversation is its
people's, and a project admin who is not in it should not reach it.

## Options considered

- **The opener owns it for its life.** Rejected: a shared conversation would be one person's to delete or empty, and
  would be left with nobody able to manage it when they leave.
- **The project's admins govern every conversation in their project.** Rejected: it would give people outside a
  conversation a say over what its members said, against adr-0041's promise that roles do not open someone's
  conversation.
- **Its own members and admins, with the opener as the first admin (chosen).**

## Decision

**A conversation belongs to its members.** Everyone added is a member: they read (filtered by their access, adr-0206),
post, add people and agents, and leave. Anyone in the organisation can be added, whatever the home (adr-0208).

**Admins** are the opener and anyone an admin promotes. Only an admin removes someone else, promotes or demotes,
renames, changes settings, archives or deletes. Agents are members that answer, never admins.

**Never without an admin.** When the last admin leaves or loses access, the longest-standing eligible member becomes
admin; when the last person leaves, the conversation is deleted, after confirmation.

**Conversation admins are not project admins.** A project admin has no say over, and no access to, a conversation they
are not in.

**Two kinds derive their membership:** a task's conversation from its project, as adr-0127 says, with no admin of its
own; an agent conversation from its home place, with the run's person as its admin (adr-0211).

The design is in the unit's [collaboration spec](../work/2026-11-23-companion-collaboration/spec/collaboration.md),
section 12.

**Leaving or being removed stops that person's work in the conversation**: their workers there stop, and their
continuations and pending approvals are cancelled, as when they lose access to a place.

**An erased person's words stay where others still are.** When a person is erased from the organisation (adr-0100),
the messages they wrote in a conversation other people are still in stay, shown as from "Former member" with their
name and picture gone. Their private conversations (any conversation no other person is in, whoever opened it),
everything sourced from their own space, and their personal data are deleted, as adr-0100 says. A shared
conversation belongs to everyone in it: removing one person's lines would leave the others' replies meaningless.

## What this binds

- Every check on reading, posting or managing a conversation takes its rule from membership and roles, never from who
  opened it.
- No role outside a conversation (organisation or project admin) opens it.
- A conversation with members of its own always has an admin while anyone is in it.
- Undoing it means conversations that are one person's again, so no shared conversation.

## Consequences

### Positive
- A shared conversation outlives any one person in it, including its opener.
- The promise that nobody outside a conversation reads it holds for groups as it did for one person.

### Negative
- No support or compliance path to read a conversation from outside, as adr-0041 already noted.
- Admin succession is automatic and may hand control to someone who did not expect it; the last admin is told who
  becomes admin before they leave.

### Risks
- **A message whose own text identifies an erased person stays.** Their name and picture go, but words that name
  them, or that only they would have written, remain in a conversation others are still in. Accepted by the owner:
  the conversation is its remaining members' as much as theirs.

## References

- adr-0041 — its Decision section's remaining rule, a chat readable only by its owner, is superseded by this record;
  the task rule and refusals that do not confirm a conversation exists stand
- adr-0077 — what others in a place see of a running conversation
- adr-0100 — leaving deactivates; erasing is separate; what an erase deletes
- adr-0127 — a task's thread is the team's
- adr-0208 — anyone in the organisation can be added, whatever the home
- adr-0211 — an agent conversation's admin is the run's person
