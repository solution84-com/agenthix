---
title: Computers
description: Give a project's agents an isolated machine to build, run and test an app on, wait for one, keep it, and get its work back.
sidebar:
  order: 11
---

A **Computer** is an isolated Linux machine that a project's agents use to build, run and test an app. It is a virtual
machine: a whole system of its own, apart from the project's files and from other work. Everyone in the project shares it. It runs on the
project's **Execution Site**, which is the machine or machines that run its agents. You manage it in **HQ**, your
organisation's home in Agenthix.

A Computer starts with a copy of the project's repositories. Work comes back only as branches, which you review and
merge as you do any other: see [Code workspaces and branches](code-workspaces.md).

The agent itself stays on the site, and works on the Computer from there. On it, it has full control: it installs
packages, runs Docker, and starts and stops what it likes. Each conversation and each task has a folder and a branch of
its own there, named after it, such as `computer/shop-12`.

**What is on a Computer can reach your model provider.** An agent sends what it reads to its model, so keep nothing on a
Computer that the provider shouldn't see. That includes the Computer's own key to the project's repositories. Agenthix
removes that key from what its tools answer, but can't remove it once it is changed into another form. The key only works for
this project and from this Computer, can't change `main`, and stops working once the Computer has ended.

## Before you start

- An organisation admin turns Computers on: **Manage** > **Settings** > **Computers**. They are off until then.
- The project's site needs a Linux machine with hardware virtualisation. A site on a Mac has none, and neither do most
  ordinary cloud servers. If **Computers** says *Computers aren't available yet*, ask your fleet admin.

## Start one

An agent asks for a Computer when its work needs one. If the project has one
already, the agent joins it. Either is a tool like any other, so you are asked first unless its permission says
otherwise. You are asked once in a conversation: while the Computer you allowed is there, the agent goes on with it. For
another one, or once it was released, you are asked again, and so you are after you pressed **Deny**, and for work in a
private channel. In a task, each person who runs it is asked for their own run.

To start one yourself:

1. Open the project and choose **Computers** in its menu.
2. Select **Start a Computer**.

If the project lets Computers use more than one environment, choose which one this Computer gets. None is chosen for you.

If the site has no room, the request waits, and the page says its place in line. Agents' runs go first. When too little
memory is free on the site's machines, the page says that too. An agent holds some of a machine's memory while it works
and for a while afterwards. A site's first machine needs about 16 GB for a Computer. With 12 GB one can start, but it waits
while more than one agent holds memory there. A further machine with about 8 GB can run one too, but the Computer may have
to wait there for the agent that asked for it.
Select **Leave the line** to stop waiting.

If a Computer that an agent waits for will not come, for example because someone left the line or Computers were turned
off, its task doesn't go on by itself: the task says why, and the person the agent works for gets a notification.

A project may have one Computer at a time, unless an organisation admin allows more. At the limit, the project's agents
share those there are.

## Give it the settings your app needs

Most apps need a database's password or a test key to start. A Computer gets such values from one of the project's
**environments** in the Vault, and only from one that a project admin has allowed: see
[Let Computers use one](../workflows/secrets-and-variables.md#let-computers-use-one). With none allowed, it gets none.

Every command on the Computer has them as environment variables. The **Computers** page names each one's environment. A
Computer gets them only as it starts, so when they change the page says so: release it and start another. If a project admin has stopped letting
Computers use the environment, the page says that too, and releasing the Computer removes the values from it.

## Open an app that runs on it

Once an agent has your app running, it can let the project's people open it:

1. Ask the agent for a preview, for example: *Start the shop and let me see it.*
2. Select **Open preview**, in the conversation or on the project's **Computers** page. The app opens in a new tab of your
   browser.

The line beside it names the app's folder, port and branch, so you know whose work you see. Members and admins of the
project can open it. After 15 minutes the tab asks you to open it again: go back and select **Open preview**.

If HQ says that nothing answers on the port, the app has stopped or is still starting. Ask the agent to look. Previews also
need a web address of their own, which a fleet admin sets up once: see
[Domain and HTTPS](../running-agenthix/domain-and-https.md).

## Keep it or release it

A Computer nobody uses is released, after an hour unless your organisation chose another time. Ten minutes before, the
person it was started for gets a notification. Select **Keep it** on the **Computers** page to start the time again, or
**Release now**.

Anyone who works in the project can select **Release** at any time. What runs in the Computer stops, for everyone.

## Its work is saved first

Before a Computer is released, it pushes what the project does not have yet:

- each branch with new commits, under its own name;
- changes that were not committed, as a last commit on their branch, *Work in progress, saved as the Computer was
  released*;
- work on a branch a Computer may not change, such as `main`, under a new name that starts with `saved-`.

**Ended in the last day**, at the bottom of the page, names the branches. To read or merge one, open the workspace under
**Files** > **Workspaces** and choose it in the branch menu, where it says *made on a Computer*. Files that Git ignores and changes put away
with `git stash` are not saved. In a project where no workspace keeps versions with Git, nothing on the Computer is saved: turn
Git on for the workspace first.

If the work can't be saved, the Computer says *Couldn't save your work*, and why. It stays, and tries again every two
minutes. A project admin can select **Release anyway**, which loses that work.

If the machine a Computer is on is lost, so is everything in it that was not pushed.

## What a Computer may push

It may make new branches and add to the ones it made. It can't change `main`, a tag, the branch of a task or a
conversation, or a branch someone else made, and it can't delete a branch or rewrite one's history.

Each branch it pushes is listed in its workspace, from the first push. A conversation can so have two: the one its agent
works on outside the Computer, and the one *made on a Computer*. You review and merge each by itself. While the Computer is
there, merging leaves its branch open for what comes next, and you can't rename or delete it. After the release you can,
and merging closes it. See [Code workspaces and branches](code-workspaces.md).

## Settings for your organisation

Organisation admins find these in **Manage** > **Settings** > **Computers**:

| Setting | What it does |
|---|---|
| **Projects may have Computers** | Turned off, no new one starts. Those that run go on until they are released |
| **At once in a project** | How many a project may have, waiting ones included: from 1 to 20 |
| **Size of each new one** | 4 GB of memory for most apps, on a machine with about 16 GB, or 12 GB for large builds, on one with about 24 GB |
| **Release when unused for (minutes)** | At least 15 |

A fleet admin can also keep Computers off a machine: see
[Add a machine to a site](../running-agenthix/add-a-site.md#add-a-machine-to-a-site).
