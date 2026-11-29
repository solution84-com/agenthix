---
created: 2026-11-25
description: A comment is a thread on one part of a file or an artefact and a record of what it is on, seen by everyone who sees that file or artefact; a conversation only refers to it, when a person sends it there. The agent there replies in the thread and moves the comment with its change; only a person resolves, and resolved is final. It carries no authority, reaches an agent only with a person's Send or reply, and a page may propose only where it points.
---

# ADR-0205: A Comment Belongs to What It's On, and a Conversation Refers to It

**Date:** 2026-11-25
**Status:** Accepted

## Context

People want to point at part of a file or of what an agent made (a button on a page, a line of code, a box in a
diagram) and say something about it. Several people review the same file: in a place, everyone who works there; on an
artefact, everyone in its conversation. Keeping each comment as a record of the conversation it was made in, as
a private draft until its author sent it, would make the same file carry a different set of comments in every
conversation, hide what one person said about a file from the others who look at it, and tie the review of a file to
whichever chat it happened to be opened beside. A review also goes round more than once: the agent changes the file,
the person checks the change and asks again, and the part pointed at has moved because of the very change asked for.
What a comment may cause is unchanged: it quotes file text, it may be
picked inside a page an agent wrote, and a page drawn in the view is untrusted content.

## Options considered

- **A record of the conversation, sent only with its author's message.** First drafted this way. The same file has one set of
  comments per conversation; people looking at the same file do not see each other's comments; a comment lives only
  as long as its conversation. Rejected: a review belongs to what is reviewed, not to a chat.
- **A comment kept in or beside the file it points at.** Travels with the file, but the file is the agent's to change,
  and anything written into it is read by every tool that reads the file. Rejected: the file carries nothing.
- **Private drafts before posting.** A person collects comments privately, then posts them. It adds a state, a tray of
  drafts and a second way to post, for something a conversation already gives: a note only for oneself goes in chat.
  Rejected.
- **Selecting several comments, then one send.** Checkboxes on rows and a send for the selection. Rejected for a
  button on each comment, in the list and on its pin, that adds it to the message box; several presses carry several
  comments in one message, with no selection mode.
- **A page sends its own feedback.** Rejected, as before: a page is agent-written content in a sandbox, and letting it
  write the words or post or send would let a page speak for a person.
- **Reopening a resolved comment.** A wrong fix returns the comment to open, with its earlier answers. It adds a
  transition back, a Reopen action on every resolved row, and a question of what a reopened comment's earlier sends
  mean. Rejected: the person replies in the thread before resolving, and something that comes back after a resolve
  is a new comment.
- **A follow-up comment, with a new pin, on the changed content.** Each round is a new comment. Rejected: the
  conversation about one part is split across comments, and the person has to pick the part again after every change.
- **Agents posting their own top-level review comments** pointing at what they changed. Rejected: two pins for one
  request, and agents would author comments every person sees on a file, outside any person's request.
- **The agent's done resolving the comment.** Quick, but a change nobody checked reads as finished, and a wrong fix
  is hidden under Resolved. Rejected: the agent replies, and only a person resolves.
- **Leaving the pin to re-finding after the agent's change.** The view searches for the old text, which the change
  was asked to alter, so the search fails exactly when the request succeeded. Rejected for the agent's reply moving
  the comment: the agent knows where the part now is.
- **One comment on several parts.** Each part would need its own anchor and re-finding, and a comment could be found
  in part only. Rejected for now: words in one comment, or an area drawn around both, cover it.
- **A record of what it is on, a thread on one part, referred to by conversations (chosen).**
- **Show an agent's reply to everyone who can access the places its turn read.** Rejected: people's words in a
  conversation name no place, so a reply could carry them to every member of the file's place.

## Decision

**A comment is a record of the file or artefact it is on**, held by hq, and stands on its own. Everyone who can see
what it is on sees it: on a file in a place, everyone who can access the place; on an artefact or an attachment,
whoever can read the part of the conversation that record is in. There are no private drafts: a comment is posted
when its author adds it. The file carries nothing.

**A comment is a thread on one part.** Its first entry is a person's words about that part; replies follow, by people
and by agents, each under its author's name. It is open or resolved. **Only a person resolves it, and resolved is
final:** there is no reopening, and something that comes back is a new comment. A resolved comment is kept for a
limited time and then removed; a comment goes with the file it is on.

**A conversation only refers to a comment.** A person sends it to a conversation with a message; each send is recorded
on the comment, which may be sent to several conversations. Once sent, a person's reply in the thread goes to that
conversation as a message carrying the comment. A message keeps its own copy of each comment it carried, so it still
reads after the comment is removed. A comment is sent only into a
part of a conversation whose readers can all see it, so a message never carries a comment some of its readers may
not see.

**A comment carries no authority.** It is a request in its author's words, with no more reach than the same words in a
message. The turn acts for the person who sent the message, with that person's and the place's authority (adr-0082,
adr-0095, adr-0060), even when the comment's author is someone else. The quoted part is presented as file content,
apart from the words. A turn expands only the comments its own message carries.

**Nothing reaches an agent without a person's Send or reply, and nothing is posted without a person's Add.** A page can
propose only where a comment points, never its words, the Add, the Send, a reply or any state; a part proposed from
inside a page is marked as such before it is posted.

**Agents only reply, and move the comment with their change.** An agent reads the comments sent to its own
conversation, in its own channel and the main conversation, never every comment on a file, and never posts a comment
of its own. On a comment sent to its conversation it replies in the thread, and in that same reply may move the
comment to where its part now is, at the file's new fingerprint; the comment then waits for a person. A move is
accepted only from that agent, only in its reply, only within the same file or artefact, and only when the file
changed during that turn; the quoted text of the moved part is read from the file by its site,
never taken from the agent. A file changed by anything else falls back to finding the part again, and the view never
writes back. An agent's reply's words are shown to those who see the comment only if they can also read the part of
the conversation it was written in, and can access every place the agent's turn read; others see "replied in a
conversation" and any move. A person's reply from the thread is fitted to the conversation again when it is sent, and
goes into the comment's place's channel when the part it was sent in no longer qualifies.

The record, the parts per renderer and the screens are in the unit's
[comments spec](../work/2026-11-23-companion-collaboration/spec/comments.md).

## What this binds

- Nothing writes a comment into a file; a comment is a row naming what it is on, and a send is a row naming the
  conversation and message. A message holds only its own copy of the comments it carried, read and filtered with it.
- Who sees a comment is who sees what it is on, checked at every read; no surface shows a comment, its words or its
  quote, to anyone else.
- No path sends a comment into a part of a conversation some of whose readers cannot see it.
- No path lets a comment raise what a turn may do, or lets its author or a page stand in for the person who sends it.
- No path, from a page or an agent, posts or sends a comment without a person's Add and Send or reply.
- No agent tool reaches a comment that was not sent to its own conversation, and no agent tool adds, resolves or
  deletes one; an agent's only change is a reply, which may move the comment under the checks above.
- No path stores a moved part's quoted text from the agent; it comes from the file, through the site's checked read.
- No path resolves a comment but a person's, and no path reopens one.
- Undoing it means keeping comments per conversation again, letting a page or an agent speak for a person, or letting
  an agent's word close a request a person has not checked.

## Consequences

### Positive
- A file has one set of comments, the same from every conversation and from Files; people reviewing it see each other's.
- A comment outlives the conversation it was sent to, and can be sent to another one later.
- An agent-written page cannot make a person say, post or send anything.
- Each round of a review happens in one thread, on a pin that follows the change, so nobody picks the part again.
- A request is never closed by the agent that worked on it; a person checks every change before it reads as done.

### Negative
- **A comment on a file in a place is visible to everyone in that place.** There is no private note on a shared file;
  a person who wants one writes it in a conversation, or on a file in their own space. Accepted.
- A place's members outside the conversation do not read an agent's reply's words, only that it replied and where the
  comment moved: a conversation is not a place, and what people typed there must not reach the whole place through a
  reply. They see the change in the file itself.
- A move is seen by everyone who sees the comment, and any conversation the comment was sent to can move it. Both stay
  inside the place. Accepted.
- Every comment an agent answers waits for a person's Resolve; open comments stay until someone resolves them.
- Something resolved and then found wrong is a new comment, not the old thread.
- Comments on a file changed by a person or another agent are found again by searching for the part, which can fail.

### Risks
- A person may post a part picked inside a page without noticing. Mitigated by the mark and the quoted text shown on
  the Add form exactly as it will be posted.
- **An agent moves a comment to the wrong place.** Mitigated: the move is accepted only after the file changed in
  that turn, within the same file; the quoted text is read from the file, so the pin always shows real content; the
  thread records where it moved from; and the comment reads to review until a person resolves it or replies.
- **An agent's reply leaks.** It could repeat something the conversation discussed privately, or from a place some
  who see the comment cannot access. Closed for its words: they are shown only to readers of the part of the
  conversation it was written in who can access every place its turn read (adr-0206), on every surface and in another
  conversation's turn. A turn replying in a thread others see carries no personal memory (adr-0210).
- **A person's file change in the same minutes as the agent's turn.** For a place's file hq cannot tell who changed
  it, so a move rests on the changed fingerprint. Accepted: the person reviewing sees where the pin went.

## References

- adr-0082 — a conversation acts with its current turn's authority
- adr-0095 — a run is on behalf of whoever started it
- adr-0060 — authority comes from the boundary
- adr-0155 — a file is drawn only by a renderer behind one boundary
- adr-0202 — artefact pages are sandboxed and send nothing without a click
- adr-0206 — every record of a conversation carries its source place
