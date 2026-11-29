---
name: Collaboration — members and the header (part of the unit's spec)
description: Who is in a conversation and what each can do, the header every conversation shares, the conversation's picture, and membership by kind of conversation.
created: 2026-11-25
author: leang
---

# Collaboration: members and the header

**Status:** Approved by the owner on 25 Nov 2026. Part of [the unit's spec](../spec.md), and section 12 of
[Collaboration](collaboration.md), which points here. Its *Today*, *What it changes*, *Security rules* and *Decisions*
cover this file too. Section numbers below are those of [Collaboration](collaboration.md).

## Design

| Role | Who | Can |
|---|---|---|
| **Admin** | Whoever started it, and anyone an admin promotes | Everything a member can, and remove members, promote or demote admins, rename, change the home (to a project they may work in, or their own space), change settings, archive, delete |
| **Member** | Everyone added | Read (filtered by their access), post, add people, add agents, leave |
| **Agent** | Added by members, or brought in by the lead | Answer as section 7 says. Never an admin |

**People and agents are both members, and agents are optional.** A conversation may be people only: with no agent in
it, the lead never runs and no model is called. Mentioning an agent (*@Kernel, can you check this?*) adds it as a member,
as adding a person does, and it answers. People-only conversations have what every conversation has (messages, photos
and files, mentions and their notifications); typing indicators, read receipts, reactions and threads of replies to
a message are not part of Agenthix (a comment's thread is [Comments](comments.md)' own).

**The header is the same for every conversation**, direct or group, with people, agents or both:

- **The title is the conversation's own title** (generated, renameable), never a member's name.
- **The second line says where and with whom:** its home (a project's name, or "Sam's space", which Sam sees as "Your
  space"), then the members other than the viewer, cut to three names and "and n more" ("Storefront · Mia, Kernel and
  Scout", as Sam sees it). In a direct chat that is the one other member, a person or an agent ("Storefront · Kernel",
  "Your space · Leo").
- **The conversation's picture**, on the left of the header and on its row in the Chat list, is made by the product,
  never uploaded: in a direct chat, the other member's picture; in a group, the first two members other than the viewer,
  in the order they joined, overlapped. It stays fixed so the conversation is recognisable; it changes only when one of
  those two leaves (the next by join order takes their place). Who spoke last is the row's preview line ("Kernel: Made
  next day the default"), not the picture. A picture someone chose would make a conversation feel permanent, and a
  long-lived conversation is where an agent's context goes stale: one topic, one conversation.
- **The right side holds only ⋯.** ⋯ holds Artefacts (with its count), Photos and files, Members,
  Rename, Change home (admins), *Agents answer only when mentioned*, Archive and Delete. The header shows no comment count: comments belong to
  files, and a message that carried comments shows them.

Membership by kind of conversation (the member row's fields are in [the records](collaboration-records.md)):

| Kind | Who reads and speaks | Admins | Deleted |
|---|---|---|---|
| A shared conversation, or one a person started | `ConversationMember` rows: its admins and members | Its admins | By an admin |
| A task's conversation | Derived from the project: anyone who can see the task reads; members of the project (not viewers) speak | None | With the task |
| An agent conversation | Derived: readers are the members of its home place, subject to its channels | The run's person | With its task or routine, or by that admin |

- Anyone in the organisation can be added, whatever the home (section 3). Any member adds; only admins remove someone
  else.
- **Never without an admin** (a conversation with `ConversationMember` rows): when the last admin leaves, the
  longest-standing member becomes admin. When the person whose own space is the home stops being a member for any
  reason (they leave, or another admin removes them), the home becomes the longest-standing admin's own space in the
  same step (section 3), so talk is never billed to someone who is no longer in it.
- **Leaving or being removed** stops that person's workers in the conversation and cancels their continuations and
  pending approvals ([safeguards](collaboration-safeguards.md) section 6). When the last person leaves, the conversation is deleted, after the usual confirmation.
- **What a person wrote stays after they go.** Leaving or being removed keeps their messages under their name. Being
  erased from the organisation keeps their messages in a conversation other people are still in, shown as from
  "Former member" with no name or picture, and deletes their private conversations (those no other person is in,
  whoever opened them) ([safeguards](collaboration-safeguards.md) section 6).
- **Deleting is admin-only.** The confirmation names what the admin can see and counts the rest without naming it ("and
  2 items you can't see"), leaving other members' Private parts out of the count. The conversation's records and files go from hq at once.
- **Conversation admins are not project admins.** A project admin has no say over a conversation they are not in.
