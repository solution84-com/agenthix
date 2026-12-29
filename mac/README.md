# The Mac's helper for Computers

> **An internal alpha.** The maintainers use it themselves. It isn't intended for public use, it isn't supported, and it
> may change or go without notice. No installation of Agenthix contains or starts it.

`agenthix-computers` is a small Swift program that runs a project's [Computers](../docs/architecture/computers.md) as
virtual machines of a Mac, for a development site on the same Mac. On Linux a site runs them itself and needs no helper.

Today it is used only for development and debugging, on a single Mac. It may become part of an app for the Mac later;
nothing about that is decided.

- **How it works, what it keeps closed and what hasn't been tried:**
  [Computers, *On a Mac*](../docs/architecture/computers.md#on-a-mac-an-internal-alpha).
- **To start it:** `scripts/dev/computers.sh`, which builds it and starts a development hq and site beside it. The
  `running-locally` skill says what it needs. It is the only way we run it.
- **Its tests:** `swift test`, in this folder, on a Mac. No check on GitHub runs them.

The program isn't signed by Apple. Stopping it ends its Computers without saving their work: release them in hq first.
