# agenthix-cli

Work inside hq from a terminal or a script, as yourself, through one of your own connections. Its commands are the
tools your hq offers a connection over MCP, read from that hq, so it always offers exactly what that hq's MCP offers.
It can do what the connection lets it do, and nothing more.

It is not the `agenthix` command: that one looks after a machine where hq or a site is installed.

It is installed from a local build of this repository, with Node 24:

```sh
cd cli && npm ci && npm run build
node dist/main.js --help        # or `npm link` once, then `agenthix-cli --help`
```

Make a connection in hq under Settings → Connections, then sign in with its token. `auth login` reads the token from
standard input, or asks for it without showing it; checks it with hq; and saves it, with the address, in
`$XDG_CONFIG_HOME/agenthix-cli/` (by default `~/.config/agenthix-cli/`), readable only by you:

```sh
agenthix-cli auth login --hq https://hq.example.com
agenthix-cli auth status      # which hq and which connection, and whether the token still works
agenthix-cli --help           # the commands this hq offers your connection
agenthix-cli milestones list --project SHOP
agenthix-cli tasks update SHOP-120 --title "Checkout rebuilt"
agenthix-cli auth logout      # removes the saved token and address; revoke the connection in hq to end it
```

The token can also come from `AGENTHIX_TOKEN`, or from the file `AGENTHIX_TOKEN_FILE` or `--token-file` names; the
address from `--hq` or `AGENTHIX_HQ_URL`, either of which wins over the saved one. On Linux and macOS a token file anyone
else can read is refused (Windows has no such check, so keep the file in your own profile). The token is never given on
the command line, and never printed.

**Output.** A list prints as a table and anything else as `key: value` lines; a note on standard error names the fields a
table leaves out, ids of other things aside. Answers people gave print in full. `--json` prints the whole answer as JSON;
`--json key,title` prints only those fields of each item. Before the command's words, fields are given as
`--json=key,title`, since a word after a bare `--json` there is the command's. There is no query language: pipe `--json`
to `jq`.

**Lists that page.** A list hq gives a page at a time (one whose tool takes a `cursor`, such as `tasks list`) is read
across pages: 50 items by default, `--limit <n>` for up to n, `--all` for every one. When more remain, standard error
says how many there are. On a command that doesn't page, `--limit` is the tool's own flag, if it has one.
`get_task_details` pages its comments separately (`--comments-cursor`), which the client does not follow for you.

**Text from a file.** Any flag that takes text can take it from a file instead: add `-file` to its name (`-` for standard
input). So a page's words need no quoting:

```sh
agenthix-cli knowledge write shop:processes/refunds.md --content-file refunds.md
```

**Files.** A command that takes a list of files, such as `artefacts publish`, sends a text file with `--file <path>`, by its
own name, or by another with `--file <name>=<path>`; give it again for more. Other files of the artefact stay as they are:

```sh
version=$(agenthix-cli artefacts read "$id" --json | jq -r .version)
agenthix-cli artefacts publish --project SHOP --id "$id" --version "$version" --file data.json
```

**Many calls from one file.** `--input <file>` (`-` for standard input) runs the command once for each line of a file of
JSON lines; each line is one call's arguments, named as the tool names them (`projectId`, not `--project`), over the
flags given; a list is paged for each line as for one command. Calls run one after another, each printing one line: its line number, then what it made or changed, or why
it failed. A failure doesn't stop the rest; the run ends with a count of done and failed on standard error. With
`--json`, each result is one JSON object a line.

```sh
printf '%s\n' '{"title":"Checkout rebuilt","labels":["gh:413"]}' '{"title":"Refunds"}' |
  agenthix-cli tasks create --project SHOP --input - --json key,title
agenthix-cli tasks list --project SHOP --label gh:413 --json key      # find a task by its label
agenthix-cli tasks list --project SHOP --all --json key,labels > existing.json
```

Exit codes:

| Code | Meaning |
|---|---|
| 0 | Done |
| 1 | Failed: hq could not do it (for example the request conflicts with a change made meanwhile, or its arguments are wrong), or sent an answer the client cannot read |
| 2 | Wrong usage: an unknown command or flag, a needed one left out, or no token or address |
| 3 | Refused: the token is unknown, expired or revoked, or the connection or its person may not do this, such as a command for a project outside the connection's projects |
| 4 | Not found: what was named isn't there; a request or a page outside the connection's projects reads as not there |
| 5 | Unreachable: hq, or what it needs (such as a site), is not answering; trying again later may work |

With `--input`, the run exits 0 when every line was done; otherwise with the code every failed line shares, or 1 when
they differ. An hq older than these codes reports a tool's refusal or error as 1; an unknown token is still 3. How to use the
client is in hq's user guide.
