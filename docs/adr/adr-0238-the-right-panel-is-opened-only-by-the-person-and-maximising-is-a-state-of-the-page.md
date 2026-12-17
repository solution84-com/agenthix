---
created: 2026-12-17
description: The panel beside the page holds one conversation view at a time (Chat, the list of conversations, a new conversation), opens only when the person asks, and is remembered by the browser; maximising it is ?full= on the page it came from, and ?c= names the conversation only while Chat is shown. Refines adr-0128's addresses.
---

# ADR-0238: The Right Panel Is Opened Only by the Person, and Maximising Is a State of the Page

**Date:** 2026-12-17
**Status:** Accepted

## Context

adr-0128 docked one conversation beside every page and put it in the address as `?c=<id>` on whatever page is shown.
The panel then grew a list of conversations and a new conversation beside Chat, all opened from a rail on the right.
Two things went wrong in use. hq filled the panel on its own with the last conversation written in, so a person who
had closed it found it open again; and with `?c=` always in the address, a reload brought back a conversation the
person had hidden. A conversation or the list also needed room of its own, the whole content area, without losing the
page underneath, and `/chat/t/<id>` already meant "open docked, keep the page".

## Options considered

**hq fills the panel with the last conversation** (as before). Rejected: the person's choice to hide it did not stick.

**Remember the panel on the person, in hq.** Rejected for now: what is open is how one window is arranged, and two
windows or two devices want different arrangements; the browser keeps it.

**Maximise as a page of its own** (`/chat`, `/chat/t/<id>`). Rejected: `/chat/t/<id>` already opens docked beside the
page, every link uses it, and a page of its own would unmount the page the person came from, so Back would rebuild it.

## Decision

- **The panel opens only when the person asks** — from the right rail, a link to a conversation, or ⌘J — and hq never
  fills it. Whether it is shown, which view, and which conversation Chat last showed are remembered by the browser.
- **It shows one view at a time:** Chat, the list of conversations, or a new conversation. Each keeps its state while
  another shows.
- **`?c=<id>` names the conversation only while Chat is shown.** Hidden, or showing another view, the address names
  none, so a reload keeps the panel as the person left it.
- **Maximising is `?full=chat` or `?full=list` on the page it came from.** The page stays mounted underneath; Back or
  restore puts the view beside it again, and going to another page does too. `/chat` opens the list maximised over
  Home.

## What this binds

- A feature that opens a conversation opens it through the panel (adr-0128) and never makes the panel open itself
  without the person's act.
- No page of its own lists conversations: the list is the panel's view, maximised when it needs room.
- Links keep `/chat/t/<id>` for a docked conversation; a maximised view is never a path.
- Undoing it means a separate Chat page again, and the panel's state moving back into the address or into hq.

## Consequences

### Positive

- A hidden panel stays hidden; what a person arranged survives a reload.
- One list of conversations, not two that drift apart.

### Negative

- On a new browser the panel starts empty: the last conversation is no longer looked up in hq.
- A shared address of a maximised view opens it maximised for the reader, which they may not expect.

### Risks

- The browser's memory is per browser, not per person: a shared computer would show one person's arrangement to the
  next after signing in. What is remembered is checked when read back (a conversation that can't be read is dropped),
  so nothing is shown that the reader may not see; this holds while that check holds.

## References

adr-0128 (the open conversation is docked; this record refines its addresses), adr-0129 (a place's sections in the
left panel).
