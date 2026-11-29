---
name: Comments — the record (part of the unit's spec)
description: The rows that hold a comment, its thread of replies and its sends, as read by a person; what is encrypted, the caps, what can be edited, the file's fingerprint, and the copy a message keeps of each comment it carried.
created: 2026-11-25
author: leang
---

# Comments: the record

**Status:** Approved by the owner on 25 Nov 2026. Part of [the unit's spec](../spec.md), and the record behind
[Comments](comments.md), whose section 2 points here. Its *Today*, *What it changes*, *Security rules* and
*Decisions* cover this file too. Section numbers below are those of [Comments](comments.md).

## Design

A `Comment`:

| Field | Holds |
|---|---|
| `id` | A sortable unique id (time, then random), made by hq |
| `file` | What it is on (section 3) |
| `sourcePlace` | The place whose content the part quotes: for a place's file, that place; for an artefact or an attachment, that record's own source place, which may be none |
| `conversation`, `channel` | For a comment on an artefact or an attachment only: that record's conversation and the part of it the record is in (the main conversation, or a place's channel). They decide who sees it (section 8). Empty for a place's file |
| `by`, `at` | The author and when it was posted |
| `part` | Which part of that file, by renderer (section 4): the part the person picked, until an agent's reply moves it |
| `fromPage` | True when the part was reported by a framed renderer (an HTML page, a PDF), so the Add form marks it (section 7) |
| `fileFingerprint` | `sha256:` and the hash of the file's content the part was taken from: when the comment was made, or when an agent's reply last moved it |
| `versions` | In the Changes view only: the pair of file fingerprints the view compares; empty otherwise |
| `says` | The person's words, the thread's first entry |
| `state` | `open` or `resolved` |
| `resolved` | Who resolved it and when, while it is resolved |
| `missingSince` | When hq first learned the file is gone; empty while it is there (section 5) |

A `CommentReply`, one per reply in the thread, in order:

| Field | Holds |
|---|---|
| `comment` | The comment it is in (the row is deleted with it) |
| `by`, `at` | A person, or an agent; and when |
| `says` | The reply's words |
| `conversation`, `channel` | For an agent's reply: where its turn ran. For a person's reply: where it was sent (section 6), or empty when it stays on the comment |
| `readPlaces` | For an agent's reply: the places its turn read (the source places of its context, computed by hq), which with `conversation` and `channel` decide who reads its words (section 8) |
| `movedFrom` | For an agent's reply that moved the comment: the part and fingerprint it moved from, so the thread can say where the pin was |

A `CommentSend`, one per message that carried the comment:

| Field | Holds |
|---|---|
| `comment` | The comment sent (the row is deleted with it) |
| `conversation`, `channel` | Where it went: the conversation and the part of it the message was sent in (the row is deleted with the conversation) |
| `message`, `by`, `at` | The message it went with, the person who sent it, and when |
| `reply` | The person's reply it carried, when it went as a reply in the thread (section 6); empty for a Send to chat |

As read by a person, with its replies and sends joined in:

```json
{
  "id": "20261124T091502114Z-a1b2c3d4",
  "file": { "place": "<project id>", "path": "files/plans/pricing.md" },
  "sourcePlace": "<project id>",
  "by": "<person id>", "at": "2026-11-24T09:15:02Z",
  "part": { "kind": "block", "lines": [14, 14], "text": "Next day delivery · the default" },
  "fromPage": false,
  "fileFingerprint": "sha256:…",
  "says": "Should next day be the default?",
  "state": "open",
  "replies": [
    { "by": "<agent id>", "at": "2026-11-24T09:21:40Z", "says": "Made next day the default.",
      "movedFrom": { "part": { "kind": "block", "lines": [12, 12], "text": "Standard delivery · 2 to 3 days" } } }
  ],
  "sends": [
    { "conversation": "<conversation id>", "channel": null, "message": "<message id>", "by": "<person id>",
      "at": "2026-11-24T09:20:11Z" }
  ]
}
```

- **Encrypted at rest** like a message body: `says`, `part` (which quotes file text), each reply's `says` and
  `movedFrom` are stored encrypted, as `ConversationMessage.body` is. A reading person gets them decrypted after the
  reading rule has decided they may read them.
- **Caps**, set once in core as defaults the architecture may tune: a person's words or reply at most 2,000
  characters, an agent's reply at most 500, the quoted text of a part at most 1,000, at most 100 replies in one
  thread, at most 500 open comments on one file, at most 30 comments in one message. A longer quote is cut and marked
  as cut.
- **What can be edited.** Until a comment is first sent, its author may edit its words or delete it; once sent, an
  agent has read those words, so they stay as they are, and the comment is resolved rather than deleted. A reply's
  author may edit or delete it until someone answers it; after that it stays, since the next entry answered it. A part is changed only by an agent's reply (section 10), never by a person or the view.
- **The fingerprint** is the SHA-256 of the file's content, given by the site with the file's facts when the file is
  opened (`FileFacts` gains it beside `version`; the site caches it by version). Comments mode is offered only where a
  file is drawn, so a file too large to preview takes no comments.

**A message keeps its own copy of each comment it carried.** When a message carrying comments is admitted, its body
(encrypted, as every body) also stores, for each comment, what the turn is given: what it is on, its source place,
author, words, part and fingerprint, and the thread's replies so far, each agent's reply with its `readPlaces`. The
copy is part of the message: it is read with it, filtered like the comment itself at every read (section 8), and goes
when the message goes. It lets an old chip still read after the comment is removed.
