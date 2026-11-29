---
name: Comments — the part and re-finding it (part of the unit's spec)
description: How each renderer anchors a comment's part, how a renderer takes part in Comments mode, how a part is found again when its file changes, moves or goes, and how an agent's reply that moves a comment takes the place of finding it.
created: 2026-11-25
author: leang
---

# Comments: the part and re-finding it

**Status:** Approved by the owner on 25 Nov 2026. Part of [the unit's spec](../spec.md), and the anchoring half of
[Comments](comments.md), whose sections 4 and 9 point here. Its *Today*, *What it changes*, *Security rules* and
*Decisions* cover this file too.

## Design

### 1. The part, by renderer

Every renderer offers its most exact anchor. Drawing an area works on anything, so no file is left without feedback.

| Renderer | The person selects | `part` holds | What the agent receives |
|---|---|---|---|
| HTML page | An element | `{ "kind": "element", "element": "<selector>", "text": "…", "near": [x, y], "line": n }` | The element, its text, roughly where it sat, its line in the source |
| Code, text | A line, a range of lines (drag in the line numbers) or highlighted text | `{ "kind": "lines", "lines": [41, 42], "text": "if (coupon)…" }` | The lines and their text |
| Markdown | A block (heading, paragraph, list item, table row) or highlighted words | `{ "kind": "block", "lines": [12, 12], "text": "open the app on port 3000" }` | The block's text and its source lines |
| JSON | A key or a value in the tree | `{ "kind": "path", "path": "orders[3].total", "value": "…" }` | The path and the value |
| Table (CSV) | A cell, a row or a column | `{ "kind": "cell", "row": 40, "column": "price", "text": "…" }`; a row or column leaves the other out | Row and column, the header name, the value |
| Diagram | A box or an arrow | `{ "kind": "node", "node": "Coupon" }` | Its name in the diagram's source |
| PDF | Some text, or an area | `{ "kind": "text", "page": 2, "text": "30 days…" }` or an area with its page | The page, the text, its position |
| Image, or any file | An area | `{ "kind": "area", "area": [0.3, 0.3, 0.3, 0.35] }` (left, top, width, height, each a fraction of the image) | The area, and a picture of it for an image |
| Changes (the diff view) | A changed line or range | `{ "kind": "lines", … }` with the pair of versions compared | Both versions, the line numbers and the change |

- **The agent always also receives the file and its version**: the file as the record names it and its fingerprint.
- **A picture of the part** is made for images, and only when the turn is built. Pages and PDFs get none, since a
  picture of them needs a renderer with no network on the site. It is cut from the file by the file's site, which
  reads it by the same checked read as any file in a place
  ([ADR-0173](../../../adr/adr-0173-nothing-outside-a-container-acts-on-a-path-a-container-can-change.md)), and given to
  the model as a picture is today. It is never stored on the comment. A picture is added, never required: when it cannot
  be made, the turn carries the part's words and says no picture was available.
- **A page renderer reports a pick; hq's page makes the comment.** The renderers drawn in the renderer's frame (HTML
  pages and PDF, both sandboxed) cannot call hq. The renderer's frame reports the pick to the view by message; the view
  checks the message came from that frame and from the files address ([files in the
  browser](../../../architecture/files-in-the-browser.md#the-renderers)), accepts only the fields of the part for its
  kind, and shows its own Add form for the person to write in. The words are always typed into hq's page, never into
  the renderer's frame, and the comment is marked `fromPage`.
- **For an HTML page,** Comments mode's script is added by the platform as the relay serves the page; the agent's files
  are never touched. The page's scripts can send its parent only three things: the pick; while the person is picking,
  where the element under the pointer or the box being dragged is (a rectangle in the frame, or nothing), so hq can
  outline it; and, while hq has told it which parts carry open comments, where each of those parts is (a rectangle in
  the frame, or that it is lost). The two outlines are advisory: the quoted part on the Add form is what is posted. hq
  tells the page a part only by its position in a list (the element's selector and the page's own text, or an area):
  never a comment's id, number, words, author or state. The pins, the outline and the card are hq's own elements drawn
  over the frame, so a page can misplace a pin or make a part read *Unpinned*, and nothing else.

#### How a renderer takes part

Each renderer entry in the registry gains an optional comment capability beside `render`; the bar does not change
([ADR-0155](../../../adr/adr-0155-a-file-is-drawn-only-by-a-renderer-behind-one-boundary.md)):

| Part of the capability | What it does |
|---|---|
| `pick` | Turns the person's selection into a `part` (and, for a framed renderer, reports it) |
| `locate(part, content)` | Finds a stored part in the file as it is now (section 2) and says where, or that it cannot |
| `pin(where)` | Draws a numbered pin at that place, in the renderer's own terms (a gutter mark, an outline, a corner badge) |
| `reveal(part)` | Scrolls to the part and outlines it, for a press on a row in the panel |

A renderer with no capability (no preview) offers no Comments mode. The area anchor is supplied by the view for every
renderer that draws pixels, so it is the fallback everywhere.

### 2. When the file changes, moves or goes

Nothing tracks edits, because people and agents change files directly. The view looks for each open comment's part
when it opens the file, starting from the comment's `part` and `fileFingerprint`. Resolved comments are never looked
for.

**An agent's move takes the place of finding it.** When the agent a comment was sent to changes the part and moves the
comment in its reply ([the agent's side](comments-agents.md) section 3), hq stores the new part, its text read from the
file by the site, and the file's new fingerprint. The next time the file is opened the fingerprint matches, so the pin
is drawn where the agent put it, with no search. Only a change made after that (by a person, another agent, or this
agent in a later turn without a move) sends the view back to finding the part, from the moved part.

| What happened | What the comment shows |
|---|---|
| The fingerprint still matches (the file is as it was when the comment was made, or when an agent's reply last moved it) | The pin is exactly where it was |
| The file changed and the part can be found | The pin moves to it. Found by its text first, then where it was |
| The part cannot be found confidently | No pin. In the list: **Unpinned**, with the part's text on hover, so it still reads clearly. On a page an element found by its selector keeps its pin even when its text changed |
| The file moved, was deleted, or its artefact is in Recently deleted | No pin. In the list: **File missing**. Restoring the artefact, or the file within 30 days, brings its pins back; after that the comment goes with the file ([Comments](comments.md) section 5) |

How each renderer finds a part with `locate`:

| Part | Found when |
|---|---|
| `element` | An element matches the selector with the same text; failing that, the one element with that text; failing that, the same text near the old position |
| `lines`, `block` | The same text is found, at the nearest place to the old lines when it occurs more than once; the text must match as a whole |
| `path` | The path exists in the tree now |
| `cell` | The column's header is found, and the row by its position when the value still matches, else by the value when it occurs once in the column |
| `node` | A node of that name is in the diagram's source |
| `text` (PDF) | The text is found on the same page, else on another page |
| `area` | Never searched: an area has nothing to find. After the file changes it shows as drawn, marked "file changed since" |

- **The view does not write back.** A pin the view moved is drawn from the stored part and fingerprint each time the
  file is opened, so the record changes only by the person's Add or an agent's move, never by a guess.
- **The list before a file is opened** (a comment chip, the agent's list). hq can learn from the site, without opening
  the file, whether the file is still there and whether its fingerprint matches (the same answer that backs a chip,
  `getFileFacts`). A file that is gone reads **Unpinned** (the file is gone) at once, and hq marks when it first learned so. A file that changed reads **File changed** until
  it is opened, and then reads **Unpinned** or has its pin.
- **A site that cannot be reached** leaves the comments listed with their words and quotes and says the file cannot be
  opened right now, as for any file in that place.
