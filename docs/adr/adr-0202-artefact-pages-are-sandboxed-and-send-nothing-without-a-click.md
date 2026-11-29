---
created: 2026-11-25
description: An HTML artefact is drawn as a page, its scripts running in the renderer's sandboxed frame on the files address, never with the person's hq sign-in. It loads only its own files and what the viewer provides, and can send nothing out without a click — no background requests, form posts, pop-ups or self-navigation. A link a person clicks opens in a new tab, straight through for the organisation's hq and an allow-list, otherwise after the full address is shown and confirmed.
---

# ADR-0202: Artefact Pages Are Sandboxed and Send Nothing Without a Click

**Date:** 2026-11-25
**Status:** Accepted

## Context

Agents make pages to show people: boards of layouts, plans, interactive tables. Today an HTML file is drawn as code,
because a page an agent wrote is untrusted: it may carry text the agent read and was talked into reproducing, and its
scripts could read what the person sees or send it somewhere. A page that only looks right when it runs needs its
scripts, and a page people use needs its links to work. Active kinds are already drawn only in a sandboxed frame on
the files address (adr-0155).

## Options considered

- **Draw HTML as code only** (today). Rejected: the whole point of a page artefact is what it looks like and does.
- **Run the page sandboxed with no way out at all**, links included. Rejected: pages often point at a pull request,
  a document or a design, and a dead link pushes people to copy addresses out of the source.
- **Refuse to draw a page in a browser that cannot enforce all of it** (Safari among them, and so every browser
  on an iPhone or iPad), showing its source instead. Rejected: it takes pages away from every phone and tablet to close a way
  out that an agent with its own internet access does not need.
- **In such a browser, draw the page with its scripts off until the person presses to run it.** Rejected for now,
  for the same reason: one more step for people, against a risk the agent's own access already carries.
- **Run the page sandboxed, with nothing sent out unless the person clicks, and an unknown address shown before it
  opens (chosen).**

## Decision

**A page artefact runs in the renderer's sandboxed frame on the files address**, never with the person's hq sign-in
and with no access to hq's API. Scripts run. The page loads only its own files and what the viewer provides, such as
the board stylesheet and diagram libraries.

**Nothing leaves without a click.** The frame is denied same-origin access, top-level navigation, pop-ups and forms,
and its policy allows requests only to the page's own address: no background requests, form posts or the page
navigating itself. The frame sits inside a document of the platform's, whose policy keeps the page from navigating
out, and the relay puts a small platform script first in every page it serves.

**A link the person clicks opens in a new tab**: straight away for the organisation's own hq and an allow-list the
organisation can extend, and for anywhere else only after the full address is shown and the person confirms.

The platform adds comment mode as it serves the page; the agent's files are never changed. This is revisited when
agents' own internet access is limited.

## What this binds

- Any new active kind an artefact can be (or any renderer that runs a file's code) gets the same frame rules.
- No feature gives a page's scripts a way to send data out, or to reach hq, without a person's click.
- Leaving for an address outside the allow-list always shows the full address first.
- Undoing it means drawing pages as code again, or trusting what an agent wrote.

## Consequences

### Positive
- Agents can show working pages, and people can follow their links.
- A page that was talked into leaking reaches nothing by itself.

### Negative
- Pages that fetch live data from elsewhere do not work; the agent must publish the data with the page.
- The allow-list is one more setting for an organisation to keep.

### Risks
- A person clicks a link a page disguised. Accepted: the full address is shown before anything outside the
  allow-list opens, and only the click's own address is reached.
- Some browsers (Safari among them, and so every browser on an iPhone or iPad) apply no policy to a page's
  request to open a connection to a host it names, so a page can make the browser look that host up with no click. The relay removes
  such requests from a page's HTML and the platform's script refuses them from the page's scripts; that is best
  effort, not a boundary. Accepted by the owner: a page holds only what its agent put in it and what a person types
  into it, the frame reaches nothing else, and an agent talked into leaking can send the same content out itself
  while agents have their own internet access. **The acceptance expires when that access is limited** (or for any
  agent that runs without it): this would then be a way out the agent does not otherwise have, and the options
  above are weighed again.

## References

- adr-0155 — a file is drawn only by a renderer behind one boundary.
- adr-0114 — the files address, a separate origin.
- adr-0201 — what an artefact is.
- The design: [the unit's artefacts spec](../work/2026-11-23-companion-collaboration/spec/artefacts.md),
  section 5.
