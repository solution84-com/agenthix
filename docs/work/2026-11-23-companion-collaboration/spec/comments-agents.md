---
name: Comments — the agent's side (part of the unit's spec)
description: What an agent receives when a person sends a comment or replies in its thread, the two tools it reaches comments with (comments_list and comments_reply), and how hq and the site check a reply that moves a comment to where its part now is.
created: 2026-11-25
author: leang
---

# Comments: the agent's side

**Status:** Approved by the owner on 25 Nov 2026. Part of [the unit's spec](../spec.md), and the agent's half of
[Comments](comments.md), whose section 10 points here. Its *Today*, *What it changes*, *Security rules* and
*Decisions* cover this file too.

## Design

### 1. What the turn receives

Comments arrive with the person's message: from Send to chat, or from a reply in a comment's thread, which is a
message carrying that comment ([Comments](comments.md) section 6). When the turn is built, hq expands each id into the
file, the part, the words and the thread so far:

```text
Comment 1 of 1, by Sam, on "pricing.md" in Storefront (files/plans/pricing.md, version sha256:9f2…)
  Part: block, lines 14–14, text "Next day delivery · the default"
  Sam says: Should next day be the default?
  Kernel replied: Made next day the default. (moved from lines 12–12, "Standard delivery · 2 to 3 days")
  Sam replied: Close, but show the price too.
```

- The quoted text and any picture (of an image's area) are marked as file content; the words and each reply as their
  author's.
- The thread carries at most the latest 20 replies, with a line saying how many earlier ones there are; `comments_list`
  gives the rest.
- An agent's reply from another conversation the comment was sent to is included only if every reader of the part of
  this conversation the turn answers in can access every place that reply's turn read; otherwise it reads "replied in
  a conversation" ([Comments](comments.md) section 8).
- A turn that expands a comment has read that comment's source place, so its reply carries that place as a source
  place ([Collaboration](collaboration.md) section 4).
- A turn that will reply in a comment's thread others see is given none of its person's memory, and does not run on
  their own model plan ([Collaboration: safeguards](collaboration-safeguards.md) section 4).

### 2. The tools

| Tool | Does |
|---|---|
| `comments_list(state?, file?)` | Lists the comments sent to the caller's conversation, in the parts its channel may read; by default those still open whose latest entry is not a reply from this conversation's agent, so the ones waiting for it. Each with id, author, file, part, words, state, its thread (filtered as in section 1), this conversation's sends, and whether the file or the part has changed |
| `comments_reply(id, words, part?)` | Posts the agent's reply in the comment's thread. With `part`, in the same step, moves the comment to that part of the same file as it now is, at the file's new fingerprint (section 3). Answers per call as below |

`comments_reply` answers:

| Answer | When | What is posted |
|---|---|---|
| `replied` | No `part`; the comment is open and was sent here | The reply |
| `replied and moved`, with the part as the site quoted it and the new fingerprint | `part` passed every check in section 3 | The reply and the move, together |
| `not found` | The id does not exist, or the comment was not sent to this conversation in a part this channel may read; the same answer for both | Nothing |
| `resolved` | A person resolved it: the thread is closed | Nothing |
| `part refused`, with the reason | A check in section 3 failed: "the file has not changed since you received the comment", "publish the artefact first", "an attachment never changes", "not a part of this file", "a PDF's text is not moved; leave the part out", "the site cannot read the file right now" | Nothing; the agent may reply again without `part`, and the view will look for the part as usual |
| `too long` | The words are over 500 characters, or the thread is full | Nothing |

- **Scoped to the caller's conversation and channel.** Each tool sees only comments sent to the calling worker's own
  conversation, in its own channel and what it may read of the main conversation
  ([Collaboration: safeguards](collaboration-safeguards.md) section 1), and is refused for any other; hq checks the agent is
  working for this conversation. A comment's id is never honoured if it was not sent there. No tool lists every
  comment on a file.
- **An agent cannot add, edit, send, resolve or delete comments.** Its only change is a reply, which may move the
  comment. If its turn ends without a reply, the comment stays as it was, open and pinned.
- **The reply** is at most 500 characters, plain text. Its words are shown only to people who can read the part of the
  conversation it was written in ([Comments](comments.md) section 8); everyone else who sees the comment sees "replied
  in a conversation" and the move. The tool's description still says to write what was changed in the file and nothing
  else from the conversation; it does not resolve the comment, which a person does.
- **Idempotent.** The same call again in the same turn (same id, words and part) changes nothing and gives the first
  answer.
- Both tools are quick tools, offered in a turn that answers a person, and found like other tools through the tool
  search ([tool search](../../../architecture/tools/tool-search.md)).

### 3. Moving a comment with the reply

An agent that changes the part a comment is on knows where that part now is; the view, searching afterwards, can only
guess. So the reply that reports the change may also move the comment: hq replaces its `part` and `fileFingerprint`,
and records where it was in the reply's `movedFrom`. hq accepts a move only when all of these hold:

1. **The caller may reply**: the comment is open and was sent to the caller's conversation, in a part its channel may
   read. Any agent of a conversation the comment was sent to may move it, and only in a reply.
2. **The same file.** The tool takes no file: the part is in the file the comment is on (for an artefact, the same
   file of that artefact). It must be a part the file's renderer can point at (its kinds in
   [the part and re-finding it](comments-parts.md) section 1), within the caps.
3. **The file changed during this turn.** When hq gives a turn a comment (as the turn is built, or in
   `comments_list`), it records the file's fingerprint as the site gave it then, for that turn. At the reply hq asks
   the file's site for its facts again; their fingerprint must differ from the one recorded for this turn, so a file
   someone else changed before the turn does not count.
   - **An artefact** must also have been published in this turn (`artefact_show`, which hq records), and the
     fingerprint is the published file's: the pin is on what people see, not on the working copy.
   - **An attachment** never changes, so a move on one is always refused.
   - **A place's file** has no record of who wrote it. hq cannot tell this turn's change from a person's made in the
     same minutes, and accepts the move on the changed fingerprint; the person reviewing the reply sees where the pin
     went.
4. **The quote comes from the file.** The agent gives only where the part is (the lines, the element's selector, the
   path, the cell, the node, the area); any text it gives is ignored. The site reads the part's text from the file at
   its current fingerprint, through the checked read, and returns the text with that fingerprint: the lines' text for
   `lines` and `block`, the value for `path` and `cell`, the element's text from the page's source for `element` (read
   as text, never run), the name for `node` once it is found in the diagram's source. An `area` has no text and is
   only checked to lie inside the image. A PDF's `text` part is not moved, since the site does not read a PDF's text.
   **A move must be to a part the file's view can point at.** hq checks the kind first, from the file's kind. A page takes
   an `element` or an `area`: the element is read from the published page's source in hq's store (an artefact's page is
   kept by hq, not a site) by a reader that only scans text, never runs or fetches anything and builds no DOM, bounded in
   size, elements, depth and selector steps; a selector must match exactly one element of a known subset. A PDF's comment
   is not moved (a moved part names no page). The agent moves the comment whenever its change moved or reworded the part
   (the owner, 28 Nov: the pin follows the change). The refusal names the kinds the file takes.
   A part the site cannot find (lines past the end, no element for the selector, a missing path, cell or node) is
   refused.

A move clears `versions`: the comment then points at the file as it now is, not at the Changes view's pair. A moved
`element` part has no `near` (the site reads the page's source and never draws it), so re-finding it later uses the
selector and the text. A move never changes what the comment is on, its words, or its earlier replies.
