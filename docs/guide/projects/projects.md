---
title: Projects, and who can join
description: Create a project in a space, choose who can find it and join it, give people and teams their roles, and set it up.
sidebar:
  order: 1
---

A **project** is a shared place where people and agents work together on tasks. Each is in one **space**, which groups a department's, a product line's or a person's projects: see [Spaces and Your space](spaces.md). Its files are kept, and its agents run, on one **Execution Site**: a machine that runs agents. Everything in it is reached from one screen.

## The Projects screen

Select **Projects** in the rail. Each project you can see is a card with its name, its description, and one line
that says what is going on in it: how many of its tasks need you, how many are running and how many are open
(**2 need you · 1 running · 6 open**), or **No open tasks**. The search box narrows the list, and so do the **Product**
and **Programme** filters when your organisation has them. Your projects come with the one with the latest activity
first.

**Boards**, **Workspaces** and **Routines** in the rail list those things across all your projects, and your own
Chat, at once: see [Boards, workspaces, routines and Workrooms across your projects](#boards-workspaces-routines-and-workrooms-across-your-projects).

Select the pin on a project's card, the pin right of the project's title on its **Overview**, or the pin that appears when you point at a project in its switcher, to pin it. A pin keeps something in your list; it never keeps a panel open. Pinned projects come first in the switcher too: a pinned project shows on
**Home** and in the chat bar, and its pin is filled. Your pinned projects come first on the Projects screen, under
**Pinned**, then **Your projects**; **Edit** beside **Pinned** moves them earlier or later. Pinned projects also come
first when you switch project.

Once spaces are read, the cards are grouped by space, Your space first, with **Personal** in it: see [All projects by space](spaces.md#all-projects-by-space). Under its name each card has one line of facts: its dates, or **Ongoing**, or **Closed** and the day once it is closed; who can find it; and **You're a member** where you are. Projects you aren't in, but may join, come under **You can join** in their space: because they are open to the organisation, or open to the space and you are a member of it. Select **Join** on one to join it as a member, or select the card to read what it is first and select **Join project** there. A private project doesn't appear to people who aren't in it. Organisation admins see, under **Other projects in the organisation**, that each other project exists, and may take one over: see [Take over a project](close-move-and-take-over.md#take-over-a-project). Closed projects are folded under **Closed**.

## Boards, workspaces, routines and Workrooms across your projects

Each of these is its own place in the rail, with its own **New** button:

- **Boards** lists every saved board you can see, grouped by project, with a **Project** filter. **New board** asks which
  project it goes in.
- **Workspaces** lists the workspaces of your projects and of your own Chat, with the **Project or Chat** filter.
  **New workspace** asks where it goes.
- **Routines** lists your projects' routines and your own, with counts, **Up next** and a card for each. **New routine**
  asks where it goes.
- **Workrooms** shows every project's agents at work on one page: see [The Workroom and Runs](workroom.md).

Selecting a row opens it inside its project, or in Chat. Inside a project, its own **Boards**, **Workspaces**,
**Routines** and **Workroom** tools show only that project's.

## Create a project

Only a team space's admins create projects in it: see [Make and run a team space](manage-a-space.md#create-a-project-in-a-space). Anyone may make a [personal project](#personal-projects) in their own space. Select **New project**, from a space's **Overview** or **Projects**, or from **Projects**.

1. Under **Space**, choose where it belongs: a team space you administer, or **Your space** for a personal project. It starts on the space you opened it from. When there is only one space to make it in, the space is shown as text, not as a choice: Jo, who joined today and runs no team space, reads **Your space**, with a line saying that a team space's projects are made by its admins and whom to ask.
2. Give it a **Name**, for what it does ("Finance operations", not "Finance"). A **Key** follows the name, two to six capital letters that start every task's number, such as `WEB-1`; type your own and it stays. Add a **Description** if you like.
3. Optionally set **Starts** and **Finishes**. With no dates it is ongoing: see [Dates](close-move-and-take-over.md#dates).
4. Choose **who can find it**: **Private**, **Open to** the space, or **Open to the organisation**. It starts on **Private**: see [Who can find a project](#who-can-find-a-project). A personal project has no choice, since only you see it.
5. For a project in a team space, **Where it runs** shows the Execution Site that will keep its files and run its agents. When your organisation has one site, it names that site; with more than one, it is a choice that starts on the space's default site. That choice is fixed once it is made. A personal project shows none. An organisation administrator is also asked **AI cost billed to** when the organisation has more than one billing profile; anyone else's project bills to the default, and an organisation administrator can change it in its **Settings**.
6. Select **Create project**. The project opens on its **Overview**.

The person who creates it is its first administrator and only member.

If you stop being an admin of the space while the dialog is open, it stays open with what you typed. The **Space** field names the space and says why, such as "Only Finance's admins create its projects. Ask Sam or Priya.", and **Create project** makes nothing: it says "No project was made in Finance" with the reason. Choose another space you administer, or Your space, or ask one of its admins.

![The New project dialog, with a name, a key and a description](https://github.com/solution84-com/agenthix/releases/download/v0.1.0/new-project.png)

## Inside a project

Selecting a card opens the project on its **Overview**: its facts (lead, site, default agent, product and access), then its sections. The rail stays, and the project's panel opens beside it: the project's name at the top, and every section with a count where it has one, the one you are on marked. The chosen section fills the screen. The panel floats when you rest the pointer on **Projects** while panels float, and stays beside the rail when you select its panel icon, **Keep the panel open**: see [Find your way around HQ](../getting-started/find-your-way.md).

To switch project, select the project's name **▾**, at the top of its panel or in the path above the page. The list opens to the right of the panel. Its first row is the project's space, which opens that space; then come **Find a project**, a search across every project you can see, **Pinned** (the projects you pinned) and **Recent** (the last three you opened, kept by HQ, so the same on every device), or **Your projects** before you have either. The project you are on is the highlighted row. Choosing a project opens it on the same section. Select anywhere outside, or press **Esc**, to close it with nothing changed.

![A project's sections in its panel beside the rail, opened on Overview](https://github.com/solution84-com/agenthix/releases/download/v0.1.0/project-sections.png)

| Section | What it holds |
|---|---|
| **Overview** | The project's facts, and each section as a row with its count. Select a row to open that section |
| **Conversations** | The conversations that worked in the project, **My conversations** and **My agent conversations** (see [Agents asking agents](runs-and-approvals.md#agents-asking-agents)). Select one to open it beside the page: see [The conversation beside your work](../getting-started/first-conversation.md#the-conversation-beside-your-work) |
| **Tasks** | See [Tasks](tasks.md) |
| **Boards** | See [Boards](boards.md) |
| **Sprints**, **Timeline** | See [Sprints and the timeline](sprints-and-timeline.md) |
| **Workroom**, **Runs** | See [Starting work](starting-work.md), [The Workroom and Runs](workroom.md) and [Follow what agents are doing](runs-and-approvals.md) |
| **Routines** | See [Routines](../automation/routines.md) |
| **Files**, **Artefacts**, **Workspaces** | See [Files, workspaces and previews](files-and-previews.md) |
| **Knowledge** | See [Knowledge](knowledge.md) |
| **Members**, **Settings** | See below |
| **Vault** | The secrets and variables the project's workflows use: see [Vault](../workflows/secrets-and-variables.md) |

At the foot of the rail are **Manage**, for administrators, **Notifications**, **Runs** and your initials, which open a menu with **Your settings**, your **Organisation**, **Help and the guide** and **Sign out**.

Below 1024 px there is no rail: **☰** opens one menu, where **Projects** has a second layer holding the project's sections, with **‹** to go back. Switching project there replaces that layer. See [On a phone](../getting-started/find-your-way.md#on-a-phone). The section is part of the address, so a link, a reload or Back returns you to it.

Your space's Overview and Settings are drawn as a project's place too, with the same menu, without **Sprints**, **Timeline**, **Workroom**, **Members** and **GitHub**, and with **Agents** where a project has **Members**: see [Your space](../getting-started/first-conversation.md#your-space).

## Personal projects

A personal project is a project only you see, for work of your own: a tax return, a side study, anything the
organisation has no part in.

1. Select **New project**, and under **Space** choose **Your space**.
2. Give it a **Name** and, if you like, a **Description**. Select **Create project**.

![The New project dialog with Just you chosen, a name and a description](https://github.com/solution84-com/agenthix/releases/download/v0.1.0/personal-project.png)

You can make as many as you like. They are in **Your space**. **Personal** is the first, made with your account (it was called **My tasks**) and kept for as long as you are in
the organisation; the others are yours to delete from their **Settings**. Nobody can be added to a personal project, and
its **Settings** have no access, members or billing parts, and its **Overview** has no lead or people. Any agent can work in it, as you: with your own
agent settings, your Claude subscription if you have one, and your own list of which models may run. It keeps its own
files, apart from your space's.

Its **Agents** page lists the agents its tasks and routines can be given to: select **Add** to put any agent in the
organisation on the list, or **Remove** beside one to take it off. **Kernel** is on the list from the start. Only you change the list, and you can still
talk to any agent in the organisation there, whether it is on the list or not.

## Roles in a project

What someone may do in a project is their role there. The organisation role doesn't change it.

| Role | What it allows |
|---|---|
| **Admin** | Everything a member does, and runs the project: its people, agents, permissions, repositories and settings |
| **Member** | Works in it: talks to its agents, starts, stops and changes work, comments and answers approvals |
| **Viewer** | Reads everything a member reads, and changes nothing |

A viewer sees a note where a member would see a button. Nothing is ever done in a project on a viewer's behalf. A project always has at least one administrator. A role in a space gives no role in a project: a space's admins and members are in a project only if its admins add them.

## Who can find a project

Under **Settings**, **Who can find it** has three choices. Each says who may see what the project is, and join it in one step:

- **Private**: only the people on its member list can see it, start a run in it, or write anything it owns. It is never named or counted to anyone else.
- **Open to** its space: the members of its space may see what it is and join it. Nobody else sees it. In Finance, this reaches Finance's members, not Dana in Shop.
- **Open to the organisation**: anyone in the organisation may.

Membership still decides who may read and act in a project, and only members do. A new project starts private. Switching a project to private first says who will lose sight of it. A personal project has no choice: it is private and never joinable.

For a project where newcomers should only read, make it private and add them as viewers.

## Add people, agents and teams

![A project's Members, with its teams, people and agents](https://github.com/solution84-com/agenthix/releases/download/v0.1.0/project-members.png)

Open **Members**. It shows who can find the project, then its teams, its people and its agents. Project administrators, and organisation administrators, select **＋ Add** and choose:

- **A person**: choose their role at the top (**Member**, **Viewer** or **Admin**), search, and select **Add** beside them. **Invite them in Organisation ›** is there for someone new.
- **An agent**: select **Assign** beside it. The first agent you assign becomes the project's default agent.
- **A team**: choose the team's role, then **Add** beside it. Everyone in the team joins at once. See [Teams](../people/teams.md).

Select a person to change their role, to open the tasks done on their behalf, or to remove them. Removing someone asks, first, who their open tasks are now done on behalf of, or whether to leave them waiting. Anyone can select **Leave this project** for themselves, unless they are its only administrator. Someone who is in only through a team is changed through the team.

## Filing projects under products and programmes

A **product** is something your organisation makes or runs, and a **programme** is a goal several projects work towards. Both only group projects: filing a project under one gives nobody access to anything. Neither is required.

Organisation administrators make them from **Organisation**, on the **Products** or **Programmes** card. Select **New**, name it, and use **File a project** on its page to add projects. Or open a project's **Settings** and choose its **Product** or **Programme**.

## Project settings

Open **Settings**. Each part saves on its own, and people who can't change a part read its value as text, with the names of the administrators who can.

| Part | What it holds |
|---|---|
| **Name**, **Key**, **Description**, **Lead** | The key starts every task's number (`WEB-1`), and is fixed once the first task exists. The lead is shown in the project's facts and has no extra rights |
| **Product**, **Programme** | Where the project is filed: see above. Organisation administrators set these |
| **Space** | The space it is in, as a link. Organisation admins see **Move to another space…**: see [Move a project](close-move-and-take-over.md#move-a-project-to-another-space) |
| **Dates** | **Starts** and **Finishes**, each optional |
| **Who can find it** | **Private**, **Open to** its space, or **Open to the organisation** |
| **Close project…** | Makes it read-only and keeps it; **Reopen** undoes it. Project admins only: see [Close a project](close-move-and-take-over.md#close-a-project) |
| **Default agent** | The agent a new conversation here starts with |
| **Execution Site** | Where it runs. Chosen when the project was made |
| **Models** | Which models may run in this project: a list that narrows the organisation's, for everyone working here, agents included. See [Which models may run](../your-tools/models.md#which-models-may-run). Shown only to project administrators |
| **Billing** | **AI cost billed to**, the billing profile this project's AI cost is charged to. Shown when the organisation has more than one. Only an organisation administrator changes it: see [Billing profiles and usage](../your-tools/billing-and-usage.md) |
| **Run time limit (minutes)** | Stops any run in the project after this long. It can only be tighter than the organisation's limit |
| **Archive finished tasks after** | How long a finished task stays in the lists before it is archived |
| **Delete** | **Delete project** removes it with all its tasks and boards, permanently. Only an organisation administrator can |
