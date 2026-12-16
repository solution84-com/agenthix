---
name: The command-line client — spec
description: agenthix-cli, a command-line client that works in hq as its person through one of their connections, its commands made from the tools that connection may use; built for scripts and bulk work the way a code host's client is, and accepted when it loads a real organisation's plan into a development hq cleanly, twice.
created: 2026-12-16
---

# The command-line client — spec

**Status:** Draft, for the owner's approval.

## Purpose and outcome

A person can already reach hq from their own tools through MCP, with a person's connection. A script or a terminal needs
the same operations as commands, and a move of a whole plan into hq needs them in bulk: hundreds of tasks created,
keyed to where they came from, checked, and run again without making duplicates. `agenthix-cli` is that client. It
works the way a code host's command-line client does (`gh`): commands by noun and verb, readable tables for people,
JSON for scripts, lists that page to the end, and many calls from one file.

The client was first built as part of a unit that was frozen before it landed. This unit brings the client onto `main`
without that unit's other parts, fills the gaps a real move needs, and proves it on one.

**Done when** the maintainers' own plan (its GitHub issues, with their parents, milestones and
labels, a few hundred tasks) is loaded into a development hq through the client, from a script, and:

- the load runs clean twice: the second run finds every task the first made and changes nothing;
- every task loaded is keyed to its source by a `gh:` label, under the parent and in the milestone its source names;
- what the client or hq lacked along the way was fixed, each in its place (see *Gaps found by the rehearsal*).

The move onto the organisation's production hq is not this unit: it is an operation, after the release this unit
ships in.

## How it runs

**One client, one person.** `agenthix-cli` acts as the person whose connection it uses, within that connection's groups
and projects, and has no authority of its own. Every act is recorded as the person's, through that connection. It is not
the `agenthix` command, which looks after a machine where hq or a site is installed; each one's help names the other.

**Commands are hq's tools.** The client reads the tools the connection may use from the hq it talks to, over the same
door MCP uses, and makes each a command: the tool's noun, then its verb (`create_task` is `tasks create`,
`list_milestones` is `milestones list`); the tool's own name works too. Flags come from the tool's arguments, help from
its description. So the client never falls behind hq, and a newer hq's tools appear without a new client.

```sh
agenthix-cli tasks list --project WEB --label gh:412 --json key,title,labels
agenthix-cli tasks create --project WEB --title "Checkout rebuilt" --parent WEB-12 --labels gh:413
agenthix-cli tasks update WEB-120 --milestone WEB-M3
agenthix-cli tasks list --project WEB --all --json key,labels > existing.json
agenthix-cli tasks create --input load.jsonl
```

**Signing in.** `agenthix-cli auth login --hq <address>` asks for a connection's token (made under Settings →
Connections) and keeps it, with the address, in a file only its owner can read. `auth status` says which hq and which
connection it uses, and whether the token still works. The token is also read from `AGENTHIX_TOKEN` or a file named by
`AGENTHIX_TOKEN_FILE`; it is never taken on the command line and never printed.

**Output.** A readable table by default. `--json` prints JSON; `--json key,title,labels` prints only those fields of
each item. There is no built-in query language: a script pipes `--json` to `jq`.

**Lists.** `--limit N` (default 50) and `--all`, which follows hq's pages to the last item.

**Many calls from one file.** `--input <file>` (`-` for standard input) on any command reads JSON lines, one call's
arguments per line, merged over the flags given. Calls run one after another. Each prints one result line (the line's
number, then what it made or changed, or why it failed); a failure doesn't stop the rest. The run ends with a count of
done and failed, and exits non-zero if any failed. This is the bulk mode for every command, so hq needs no bulk tool of
its own.

**Exit codes.** 0 done; 1 failed; 2 wrong usage, or no token or address; 3 refused; 4 not found; 5 unreachable. hq
sends its error's kind beside a tool's error so the client can tell them apart.

**Installing.** From a local build of the repository (`cli/`), with Node. Publishing it to the public npm registry, and
a one-command install, are separate work and not needed for the rehearsal.

## What changes in hq

- **`list_tasks` pages** past its 200 a call: it takes a cursor and answers with the next one while more remain. Other
  list tools with a cap and no paging get the same shape. *(On the fix branch: a fault of today's hq.)*
- **A task is found by its label.** `list_tasks` rows carry the task's labels, and `list_tasks` takes a `label` filter
  (exact match), so a load can find `gh:412` and skip it.
- **A tool's error says its kind** (refused, not found, conflict, unreachable) beside its text.
- **A connection is offered only the tools it may use.** Today hq lists every tool and refuses at the call.
- **Finishing a sprint names the sprint** and finishes it only while it is current. *(On the fix branch.)*

## Gaps found by the rehearsal

The rehearsal will find more. Each is placed where it belongs:

- **A fault of today's hq or its planning** — a list that won't page, a field a tool can't set — goes on the fix branch
  (`fix/0.2-fixes`), one commit each, and lands first.
- **Something the client lacks or gets wrong** goes on this unit's branch.
- **A feature hq doesn't have** (known already: no tool to create a space or a custom field) is decided with the owner:
  added in this unit when the move can't happen without it, otherwise done by hand for the rehearsal and raised.

## The rehearsal

1. **The map** — how the plan's repositories, epics and milestones become spaces, projects, parents and
   milestones in hq — is redrawn for what hq has today and agreed with the owner before anything is loaded.
2. **A load script** (a one-off, kept out of the repository) reads the source issues with `gh` and writes JSON lines;
   the client loads them with `--input`, parents before children, and keys each task with its `gh:` label.
3. **A development hq**, fresh, through a connection of the owner's. The load runs, then runs again; the second run
   must change nothing.
4. **Checked** by reading back through the client: counts per project match the source, every task has its label, its
   parent and its milestone.
5. Run until it is clean twice. Each gap found is fixed in its place before the next run.

## What was decided, and why

| Decision | Why |
|---|---|
| The client's acceptance is the rehearsal of a real move | Made-up data can't show whether it does its job; a real plan of a few hundred linked tasks does |
| Commands are made from hq's tools, not written by hand | The client can't fall behind hq, and MCP and the client stay one surface |
| Bulk is `--input` on every command, not a bulk tool in hq | One mechanism for every command; hq's tools stay one item each, with their own checks |
| Labels in list rows and a `label` filter, not full-text search | Enough to key a load to its source and skip what exists; search is its own work |
| No built-in `jq` | The client keeps no dependencies; `jq` is one pipe away |
| `auth login` now | It is how a person first meets the client; a hand-made token file is easy to get wrong |
| Fixes on their own branch, under this unit's | A fault of today's hq is fixed without mixing into the client's history, and lands first |

## Not in this unit

- Publishing to the public npm registry, and the one-command install.
- The move onto the production hq, and the workflows that follow it.
- The frozen unit's other parts: live pages and requests through a connection, and its approval group.
- Dependency and security updates (their own chore, before the release).
