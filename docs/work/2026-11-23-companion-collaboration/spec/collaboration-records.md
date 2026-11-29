---
name: Collaboration — the records (part of the unit's spec)
description: The rows behind a shared conversation — a member, a channel, and the source places and channel every content record carries — with what each field holds and how the columns are stored.
created: 2026-11-26
author: leang
---

# Collaboration: the records

**Status:** Part of [the unit's spec](../spec.md), and the record shapes behind sections 4, 5 and 12 of
[Collaboration](collaboration.md) and [members](collaboration-members.md). Its *Today*, *What it changes* and
*Decisions* cover this file too. All of these rows are hq's: no site and no agent reads or writes them, and nothing
here crosses to another program. The other records of a conversation are in [Artefacts](artefacts.md) section 3,
[Attachments](attachments.md) section 2 and [Comments: the record](comments-record.md).

## A place, as these records name it

A **place** is a project or a person's own space. A record names one as a kind and an id: `project` with the project's
id, or `person` with the person's id. Where one text value is needed (a set, a key), it is written `project:<id>` or
`person:<id>`. The organisation's own knowledge place is not a place a conversation works in, so it is never named
here.

## `ConversationMember`

One row per person or agent in a conversation that has members of its own
([members](collaboration-members.md): a task's conversation and an agent conversation derive theirs and have none).

| Field | Holds |
|---|---|
| `conversation` | The conversation; the row is deleted with it |
| `person` or `agent` | Exactly one of the two: who the member is. One row per person, and one per agent, in a conversation |
| `role` | `admin` or `member`. An agent is always `member` |
| `joinedAt` | When they joined. It orders the conversation's picture and decides the longest-standing member and admin |
| `addedBy` | The person who added them; for the opener, themselves; for an agent the lead brought in, the person whose message it answered |
| `modelPick` | For a person: the model and provider they picked, or empty for *Automatic* ([which model answers](collaboration-models.md)). Empty for an agent |

Leaving or being removed deletes the row; what the person wrote stays, under their name. Erasing the person keeps
what they wrote in a conversation other people are in, shown as from "Former member" ([safeguards](collaboration-safeguards.md)
section 6). Joining again makes a new
row with a new `joinedAt`.

## `ConversationChannel`

One row per part of a conversation other than the main one: a place's channel, or a person's Private channel (the
channel of their own space). hq opens it the first time a record must go there
([Collaboration](collaboration.md) section 5); it is never opened by an agent or by hand.

| Field | Holds |
|---|---|
| `conversation` | The conversation; the row is deleted with it |
| `place` | The place whose channel it is. One row per place in a conversation |
| `openedAt` | When hq opened it |
| `lastSeq` | The order counter for the messages in this part, counted on its own ([safeguards](collaboration-safeguards.md) section 5). The main conversation keeps `Conversation.lastSeq` |
| `title` | Its generated title, when it has one |

Who reads a channel is never stored: it is whoever is a member and can access its place at the moment of reading; for
a Private channel, that one person.

## Source places and channel, on every content record

Every record that can carry content ([Collaboration](collaboration.md) section 4) gains two columns: messages,
operations and their cards, summary segments, artefacts, attachments, and the comments on artefacts and attachments.

| Column | Holds | Stored as |
|---|---|---|
| `sourcePlaces` | The places its content came from: none, one or several. Set by hq, never by an agent or a client | A set of place values (`project:<id>`, `person:<id>`), empty for none, indexed so that "every record whose source places include this place" is one query |
| `channel` | Where it shows: a `ConversationChannel`, or empty for the main conversation | A reference to the channel row; deleting the channel is refused while records point at it |

- **A viewer sees a record only if they can access every one of its source places**, checked at each read. The
  channel says where it is drawn, never who may read it.
- **An attachment** stores one place or none in `sourcePlaces`, and its `channel` is that place's channel
  ([Attachments](attachments.md) section 2 describes them as one field for that reason).
- **A summary segment** is kept per source place and per channel, so no segment mixes what different readers may
  see.
- **A comment on a place's file** carries its place as `sourcePlace` and no channel
  ([Comments: the record](comments-record.md)); it is not a conversation's record.
- **In a conversation of one person**, hq writes `sourcePlaces` as the home (or the operation's admitted place) and
  leaves `channel` empty: nothing needs a channel until someone is added.

`ConversationPlace` rows (the places a person added with *Add place…*) are carried forward as places already used,
then the table is deprecated ([Collaboration](collaboration.md), *Records and migrations*).
