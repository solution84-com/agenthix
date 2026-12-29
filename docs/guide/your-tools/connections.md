---
title: Claude Code and other tools
description: Let a tool outside Agenthix, such as your own Claude Code, work in HQ as you.
sidebar:
  order: 4
---

A **connection** lets a tool outside Agenthix, such as your own Claude Code or any other MCP client, work in **HQ**
as you. HQ is your organisation's home in Agenthix. A connection can do only what you can, and only what you turn
on for it.

## Create a connection

![The New connection form, with a name, permissions, projects and an expiry](https://github.com/solution84-com/agenthix/releases/download/v0.2.0-rc.1/new-connection.png)

1. Open **Settings**. Under **Devices and connections**, beside **Connections**, select **Manage**.
2. Select **New connection**.
3. Enter a **Name** that says what will use it, such as `Claude Code on my laptop`.
4. Under **Permissions**, tick what the connection may do. Each only narrows what you can do yourself:

   | Permission | What it covers |
   |---|---|
   | **Read** | Projects, boards, tasks, comments and the roadmap. On to begin with |
   | **Change tasks** | Create, edit, move, comment on and delete tasks and milestones, run sprints, ask you questions, say how its work on a task goes, read and add [events](../projects/events.md), and read and change what agents are told under [Working with you](your-settings.md#working-with-you) |
   | **Start work** | Run a task, set a schedule or a routine. The work runs on your behalf |
   | **Read pages** | Search and read [Knowledge](../projects/knowledge.md), the organisation's included, and read projects' artefacts and status updates |
   | **Write pages** | Write a project's Knowledge, artefacts and status update, and never delete them. Turning it on turns on **Read pages** |
   | **Manage** | Change the organisation's name, vision and mission, create projects, spaces, boards, agents and teams, and change or delete products and task types, only where your role already allows it |

5. Under **Projects**, choose **All my projects**, or **Only these** and tick the projects.
6. Choose **Expires after**: 7, 30, 90, 180 or 365 days. It begins at 90.
7. Select **Create connection**.

## Copy the token now

HQ then shows **“Claude Code on my laptop” is ready** with three things to copy: the **Token**, the **Address**
(it ends in `/mcp`) and **Add it to Claude Code**, a command for Claude Code:

```sh
claude mcp add --transport http agenthix <address> --header "Authorization: Bearer <token>"
```

Run it where Claude Code is installed, with the address and token HQ shows. For another MCP client, give it the
address and send the token as a bearer token in the `Authorization` header.

**The token is shown once.** HQ keeps only a fingerprint of it. If you lose it, revoke the connection and create
another. Select **I have copied it** when you have it.

## Work from a terminal with agenthix-cli

`agenthix-cli` does the same from the command line, for a terminal, a script or an assistant that runs commands. Its
commands are the tools your HQ offers this connection, read from your HQ each time: a command whose permission is off
for the connection isn't offered, and asking for it names the permission to turn on. It is a different command from
`agenthix`, which looks after a machine where HQ or a site is installed.

1. Build it from a copy of the Agenthix repository, on a computer with Node 24:

   ```sh
   cd cli && npm ci && npm run build
   npm link        # once, so that agenthix-cli runs from anywhere; or run node cli/dist/main.js
   ```

2. Sign in with the token of a connection you created above:

   ```sh
   agenthix-cli auth login --hq https://hq.example.com
   ```

   It asks for the token without showing it as you paste it, or reads it from standard input
   (`agenthix-cli auth login --hq https://hq.example.com < token.txt`). It checks the token with your HQ, then keeps it
   and the address in `~/.config/agenthix-cli/` (or `$XDG_CONFIG_HOME/agenthix-cli/`), readable only by you. Never
   type the token on the command line, where other people on the computer and your shell's history can read it;
   `agenthix-cli` refuses it there. In a script you can set `AGENTHIX_TOKEN` and `AGENTHIX_HQ_URL` instead.

3. Check it: `agenthix-cli auth status` names the HQ, the connection by the first characters of its token (as
   **Connections** lists it), and whether the token still works.
4. Run `agenthix-cli --help` to see the commands. They are grouped by what they work on:

   ```sh
   agenthix-cli milestones list --project SHOP
   agenthix-cli tasks list --project SHOP
   agenthix-cli tasks update SHOP-120 --title "Checkout rebuilt"
   ```

`agenthix-cli tasks update --help` shows one command's flags. A list prints as a table. Add `--json` for the whole
answer as JSON, or `--json key,title` for only those fields of each item; pipe it to `jq` to go further.

A long list, such as a project's tasks, comes 50 at a time: when there are more, `agenthix-cli` says how many. Add
`--limit 300` for up to 300, or `--all` for every one. `--label` finds the tasks that carry one label, exactly as
written:

```sh
agenthix-cli tasks list --project SHOP --all --json key,title,labels > tasks.json
agenthix-cli tasks list --project SHOP --label gh:413
```

**Tasks by due date.** `agenthix-cli tasks list --project SHOP --order due` gives the soonest due first, each with its
date, and those with no due date last.

**Knowledge pages.** With **Read pages** and **Write pages** on, a tool can search, read, write and edit Knowledge in
the projects the connection reaches. A page is named by its project first, as the search shows it. Add `-file` to any
flag that takes text to send a file's words:

```sh
agenthix-cli knowledge search --pattern refund
agenthix-cli knowledge read shop:processes/refunds.md
agenthix-cli knowledge write shop:processes/refunds.md --content-file refunds.md --version <version>
```

To change a page that exists, give the version you read. If someone changed the page since, nothing is saved, and the
answer has the page as it is now. A tool can read the organisation's pages, but can't change them.

**Artefacts and status updates.** With **Write pages** on, a tool can publish a project's artefacts and its status
update, sending only the files that changed. So a script can keep a page's numbers up to date with no agent involved:
the page reads them from a file of its own, such as `data.json`, and the script sends that file.

```sh
version=$(agenthix-cli artefacts read "$id" --json | jq -r .version)
agenthix-cli artefacts publish --project SHOP --id "$id" --version "$version" --file data.json
```

The other files stay as they are. To take one away, name it with `--remove old.json`. To send the whole page again, add
`--replace-all` and a `--file` for each of its files. If someone published since the version you read, nothing is published: read
the version again and send again. A page someone has open shows the new version within about half a minute. For the status
update, use `status read` and `status write` in the same way.

Loading a page again loses the reader's place in it. A page can avoid that when only its data changed: Agenthix sends the open
page an `artefactchange` event with the files that changed, and a page that draws them itself says so with `preventDefault()`:

```js
addEventListener('artefactchange', event => {
  const file = event.detail.files.find(f => f.path === 'data.json')
  if (!file) return
  draw(JSON.parse(file.text)) // the page's own function
  event.preventDefault()
})
```

`files` holds each data file that changed since the page was opened, as `{ path, url, text }`; `text` is `null` for a picture, which
`url` shows. If the page doesn't call `preventDefault()`, or its HTML, scripts or styles changed too, it loads again.

**Many changes at once.** `--input <file>` runs a command once for each line of a file of JSON lines, each line that
call's arguments, named as the tool names them, over the flags you give. `-` reads standard input:

```sh
cat > load.jsonl <<'JSON'
{"title":"Checkout rebuilt","labels":["gh:413"]}
{"title":"Refunds by card"}
JSON
agenthix-cli tasks create --project SHOP --input load.jsonl
```

Each line prints one result: its line number, then what it made or changed, or why it failed. A list command reads
each line's list as `--limit` or `--all` says. A failed line does not
stop the rest, and the run ends with how many were done and how many failed.

**Task types for the whole organisation.** An organisation admin can define a task type once, with its statuses, and
every project offers it beside its own types. A change to it shows in every project. They are made and changed only
from a connection with the **Manage** permission, not limited to some projects:

```sh
agenthix-cli org-task-types create Bug --icon bug \
  --statuses '[{"name":"Reported","state":"BACKLOG"},{"name":"Triaged","state":"TODO"},{"name":"Fixing","state":"IN_PROGRESS"},{"name":"Fixed","state":"DONE"}]'
agenthix-cli org-task-types list
agenthix-cli tasks create --project SHOP --title "Crash on save" --type <typeId>
```

Each status names its task state, and every state needs at least one. Leave out `--statuses` for one per state. A name
can't be one a project's own type already has, nor the other way round. `org-task-types update` renames one or changes
its icon; `org-task-types archive` stops new tasks being made of it, once none of its tasks is open anywhere, and
`--archived false` brings it back. It is never deleted. Projects' settings don't show these types yet, and can't change
them.


For a script, it exits with a number:

- 0 when done;
- 1 when it failed;
- 2 when the command was wrong, or no token or address was given;
- 3 when HQ refused it, such as a command for a project outside the connection's projects;
- 4 when what it named isn't there;
- 5 when HQ, or what HQ needs for it, isn't answering, so trying again later may work.

With `--input`, it exits 0 when every line was done; otherwise with the number every failed line shares, or 1 when
they differ.

`agenthix-cli auth logout` removes the saved token and address. The connection itself works until you revoke it.

## Keep an eye on your connections

Each connection lists its **Permissions**, its **Projects**, when it was **Last used** and when it **Expires**.

What a connection does carries its name and yours, such as **Claude Code, for Avery**, in a task's activity and comments,
in a milestone's activity and in a Knowledge page's history. It keeps the name the connection had then, even once you revoke it. Changes made
before HQ kept this show your name alone.

A tool that works on a task can say how it goes, and the task shows it to everyone who works in the project: see
[Who does a task](../projects/tasks.md#who-does-a-task).

- **Change permissions** opens the connection's own page. Tick what it may do and select **Save**. It applies from the
  next thing the connection does, and the token stays the same. A connection made before **Read pages** and
  **Write pages** existed has them off.
- **Renew for 90 days** starts its time again.
- **Revoke** ends it at once, after you confirm. Anything using it stops working. Questions it asked that nobody has
  answered yet are withdrawn. You can have up to 25 active connections.

Revoke a connection when you stop using the tool, or if you think a token has leaked. Connection tokens begin with
`ahx_conn_`, so a leaked one is easy to recognise.
