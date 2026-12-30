---
title: Files, workspaces and previews
description: Read what a project keeps, back it up to GitHub, and open the apps agents build in its workspaces.
sidebar:
  order: 4
---

A project keeps its files on its **Execution Site**, the machine that runs its agents. Four tools under **Files** in a project show them: **Files**, **Artefacts**, **Knowledge** and **Workspaces**. The project's Members and Admins can read **Files**, **Knowledge** and **Workspaces** (**Artefacts** lists what you may read of its conversations), and every agent that runs in the project works with the whole of it. To keep something from other people or from agents, keep it in your own space in **Chat**, or in a project they aren't part of.

## Files

**Files** holds the project's documents, newest first. Search by name, open a folder, or select a file to read it. An open file takes the whole tool, and **▤** in its header shows the folders beside it again.

Agents write the files; you read them. If a project has none, **Files** says so and suggests asking an agent to write one, for example "put this in specs". A file opens in place, the folders folding away, and **Download** saves it: see [Open and download files](open-and-download-files.md). **Full screen** is in its header, and the **⋯** menu has **Copy link**, **Copy path** and **Mention**, which puts the file into the message you are writing. **Upload** puts files into the folder shown, for anyone who may work in the project, and files can be dropped on it: see [A task's files](task-files.md#upload-a-file). The files a task's runs wrote are in the task's **Files** tab.

If the project's files are a git repository, the git line above them, described under [Git at a glance](#git-at-a-glance) below, says where it stands.

### Back it up to GitHub

The first line of **Files** says where the project is backed up: **Backed up to** a repository, or **Not backed up**.

1. Select **Back up to GitHub**. It opens the same steps as connecting a workspace.
2. Choose **A new repository** or **An existing repository**, the GitHub account and the name, then select **Create and connect** or **Connect**. A new repository is private, with the project's files pushed to it.
3. Select **Manage** later to see it, or to **Disconnect**.

Only a project administrator can back a project up or disconnect one. Connecting needs the GitHub App set up and an account allowed for the project: see [Connect GitHub](../workflows/connect-github.md). Once connected, agents push and open pull requests through workflows that a person approves once.

## Artefacts

An **artefact** is what an agent makes in a conversation for you to open and improve together: a page, a document, a diagram, a table of options, or any set of files. Ask for one in a conversation, for example "make a small page about our launch", and its card appears there. An artefact made in a conversation is kept with it, not in **Files**, and always shows the agent's latest version. **Artefacts** in the conversation's **⋯** menu, with its count, lists its artefacts, last updated first, with **Recently deleted** under them. A project's **Artefacts** starts with [those the project keeps itself](#artefacts-kept-by-the-project). Under **From conversations** come those of the conversations homed in it that you can read, its tasks' conversations included, newest first under **Today**, **This week** and **Older**, each naming its conversation; **Your artefacts** lists every one you can read.

An artefact opens full screen. An HTML page is drawn running, but sandboxed: it can run scripts and load its own files, and it can send nothing anywhere and open nothing on its own. A link in it opens in a new tab at once only for a place in Agenthix or on a short list of trusted sites; for any other, a dialog, **Leaving Agenthix**, shows the full address and opens it only when you select **Open**. A Mermaid diagram is drawn as a diagram. Any other file is drawn as it is in [Open and download files](open-and-download-files.md). With several artefacts in a conversation, the bar steps through them in the order they were first shown.

Its bar has **Comments · n** to [comment](comments.md) on any part, **Chat** to talk about it beside it, and **Copy to…**. **⋯** has **Files (n)**, **Share…**, **Download** and **Delete**.

- **Copy to…** copies its files into a new folder inside a folder you choose in a place, as ordinary files of that place from then on. The new folder is named after the artefact, and the screen says its name before you press; if a folder of that name is already there the new one gets a number, and nothing is replaced or merged. A copy goes only into the place the artefact came from, or, for one made in the whole conversation, any place you may write in; otherwise the screen says *This came from Payments; copy it there, or share it first*. An agent's `artefact_copy` follows the same rule. For a project, **Copy it into** also offers **Project artefacts**, which keeps it as one of the project's own, with no folder to choose.
- **Share…**, for an artefact made in a project's part of a conversation, puts all of it into the whole conversation, as a snapshot marked *shared from* the project, after a preview of who will see it. See [Conversations with other people](shared-conversations.md#what-each-person-sees).
- **Delete** keeps it in **Recently deleted** for 30 days, where **Restore** brings it back. An organisation's retention setting may clear one sooner, and its card then says **Removed under the organisation's retention policy**. Deleting its conversation deletes its artefacts.

### Artefacts kept by the project

A project can keep artefacts of its own, listed first under **Kept by the project**. Everyone who works in the project sees them, and they stay when a conversation is deleted. A Viewer and a Planner don't see them. There are three ways to add one:

- **Copy to…** on an artefact in a conversation, then **Project artefacts**. The original stays in its conversation, and changing one doesn't change the other.
- An agent working in the project, when you ask it to publish something there. An agent that can only read can't.
- A tool of yours that writes through a [connection](../your-tools/connections.md) with **Write pages**.

Each row says who last updated it and when. Publishing can send only the files that changed, and the others stay; earlier versions aren't kept. So a page can read its numbers from a file of its own, such as `data.json`, that [a script keeps up to date](../your-tools/connections.md#work-from-a-terminal-with-agenthix-cli). **Delete** moves it to **Recently deleted** at the end of the list, where **Restore** brings it back for 30 days. These artefacts take no comments.

## Status update

A project's **Status update** is one page that an agent writes and designs: how the project is going, the risks, what was learned and why dates moved. Everyone who works in the project sees it, with who updated it and when; a Viewer and a Planner don't. **Full screen** opens it over the whole window, and **⋯** has its files, **Download** and **Delete**.

**Status update** in **Your space** is your own, across your projects. Only you see it.

Nothing writes it until you ask. There are two ways, and both can be used:

- **Turn on**, on the page. An agent that works in the project then writes it at 18:00, Monday to Friday. From then on the page says who writes it and when, with **Write one now**, **Change** and **Turn off**. It is a [routine](../automation/routines.md) like any other: **Change** opens it, to give it another agent, another time or other instructions, and it runs on behalf of whoever changed it last. An agent that can only read can't write it.
- A tool of yours, through a [connection](../your-tools/connections.md) with **Write pages**.

## Knowledge

**Knowledge** is what the project shares: its processes, decisions and reference, as pages in sections. Agents search it when they need it and change a page only when you ask. Nothing here is read on every run. See [Knowledge](knowledge.md) for finding, writing, restoring and who may change a page.

## Workspaces

A **workspace** is a codebase agents build in. It can be empty or come from a GitHub repository, and a conversation in the project can work in any of them.

![Workspaces, with a codebase that has a repository and one that has none yet](https://github.com/solution84-com/agenthix/releases/download/v0.3.0-rc.1/project-workspaces.png)

### Make one

1. Open **Workspaces** and select **New**.
2. Give it a **Name**, such as `docs-site`.
3. Under **Start from**, choose **A GitHub repository**, and type its **Repository address**, or **Empty**, to connect one later.
4. Select **Create**.

Or ask in a conversation: "set up a docs site in a new workspace".

### Open one

Each card shows the workspace's name, its repository and its site. If it has no repository, **Connect GitHub** is on the card. Select a card to open it as a file explorer. At the top:

- **About** shows its repository and site, **Tools agents may use** (**Change** to narrow them), and, once a repository is connected, the **Workflows that reach GitHub**, the **GitHub workflows in the repository** and the **Secrets on GitHub**. See [Connect GitHub](../workflows/connect-github.md#what-a-connected-workspace-shows).

The **⋯** menu has **Delete workspace**. The repository isn't affected.

A file in a workspace opens in the same view as any other file, folding the tree away the same way: see [Open and download files](open-and-download-files.md).

### Git at a glance

For branches, merging into main and the workspace view of a workspace with Git, see [Code workspaces and branches](code-workspaces.md).

If the workspace is a git repository, one line above its files says where it stands, read when you open it and again when
you return to the page:

- **⎇ main · ✓ No changes · Last commit `a41f2c9` "Add Q3 chart page" by Kernel, 12 min ago**: the branch, whether anything is
  uncommitted, and the last commit with its short id, first line, author and how long ago.
- **● 3 changed** in place of **✓ No changes**: three files differ from the last commit.
- **● 12 new files · No commits yet**: the repository has no commits.
- **⚠ Merge in progress** or **⚠ Rebase in progress**: an agent left one unfinished.
- **detached at** and a commit id, when no branch is checked out.

The line only reports: it has nothing to select, and Agenthix never commits, fetches or pushes on its own. A folder that isn't
a git repository has no line, and neither does one whose machine isn't answering. This is separate from **Backed up to**, which
is about GitHub.

## Live previews

To see an app an agent is building run today, ask for it on a [Computer](computers.md#open-an-app-that-runs-on-it): it opens in a
browser tab. **Live previews**, which will show it beside the conversation without a Computer, are not available yet. A live preview belongs to a branch of a
code workspace, or to `main`, and opens from **Live preview** in the workspace view. See [Live previews](live-previews.md) for
opening one, working with the agent while it runs, services, install scripts, secrets and who may do what.

An install reached only by a network address has no live previews, because each app needs an address of its own. See
[Live previews](../running-agenthix/domain-and-https.md#live-previews).
