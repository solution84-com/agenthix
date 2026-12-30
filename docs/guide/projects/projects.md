---
title: Projects, and who sees what
description: Create a project in a space, choose who can see its tasks, give people and teams their roles, and set it up.
sidebar:
  order: 1
---

A **project** is a shared place where people and agents work together on tasks. Each is in one **space**, which groups a department's, a product line's or a person's projects: see [Spaces and Your space](spaces.md). Its files are kept, and its agents run, on one **Execution Site**: a machine that runs agents. **HQ** is your organisation's home in Agenthix, the part you open in a browser. Everything in a project is reached from one screen.

## The Projects screen

Select **Projects** in the rail. Each project you can see is a card with its name, its description, and one line
that says what is going on in it: how many of its tasks need you, how many are running and how many are open
(**2 need you · 1 running · 6 open**), or **No open tasks**. The search box narrows the list, and so do the **Product**
and **Program** filters when your organisation has them. Your projects come with the one with the latest activity
first.

**Boards**, **Workspaces** and **Routines** in the rail list those things across all your projects, and your own
Chat, at once: see [Boards, workspaces, routines and Workrooms across your projects](#boards-workspaces-routines-and-workrooms-across-your-projects).

Select the pin on a project's card, the pin right of the project's title on its **Overview**, or the pin that appears when you point at a project in its switcher, to pin it. A pin keeps something in your list; it never keeps a panel open. Pinned projects come first in the switcher too: a pinned project shows on
**Home** and in the chat bar, and its pin is filled. Your pinned projects come first on the Projects screen, under
**Pinned**, then **Your projects**; **Edit** beside **Pinned** moves them earlier or later. Pinned projects also come
first when you switch project.

Once spaces are read, the cards are grouped by space, Your space first, with **Personal** in it: see [All projects by space](spaces.md#all-projects-by-space). Under its name each card has one line of facts: its dates, or **Ongoing**, or **Closed** and the day once it is closed; who sees its tasks; and your role, such as **You're a member** or **You're a Planner**. Projects you weren't added to, but whose tasks you can see, come under **Others you can see** in their space. A project only its people see doesn't appear to anyone else. Organisation admins see, under **Other projects in the organisation**, that each other project exists, and may take one over: see [Take over a project](close-move-and-take-over.md#take-over-a-project). Closed projects are folded under **Closed**.

## Boards, workspaces, routines and Workrooms across your projects

Each of these is its own place in the rail, with its own **New** button:

- **Boards** lists the saved boards of the projects you are in, grouped by project, with a **Project** filter. **New board** asks which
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
4. Choose **Who can see its tasks**: **Only its people**, **Everyone in** the space, or **Everyone in the organisation**. It starts on **Only its people**: see [Who can see a project's tasks](#who-can-see-a-projects-tasks). A personal project has no choice, since only you see it.
5. For a project in a team space, **Where it runs** shows the Execution Site that will keep its files and run its agents. When your organisation has one site, it names that site; with more than one, it is a choice that starts on the space's default site. That choice is fixed once it is made. A personal project shows none. An organisation administrator is also asked **AI cost billed to** when the organisation has more than one billing profile; anyone else's project bills to the default, and an organisation administrator can change it in its **Settings**.
6. Select **Create project**. The project opens on its **Overview**.

The person who creates it is its first administrator and only member.

If you stop being an admin of the space while the dialog is open, it stays open with what you typed. The **Space** field names the space and says why, such as "Only Finance's admins create its projects. Ask Sam or Priya.", and **Create project** makes nothing: it says "No project was made in Finance" with the reason. Choose another space you administer, or Your space, or ask one of its admins.

![The New project dialog, with a name, a key and a description](https://github.com/solution84-com/agenthix/releases/download/v0.3.0-rc.1/new-project.png)

## Inside a project

Selecting a card opens the project on its **Overview**: see [The Overview](#the-overview). The rail stays, and the project's panel opens beside it: the project's name at the top, and every section with a count where it has one, the one you are on marked. The chosen section fills the screen. The panel floats when you rest the pointer on **Projects** while panels float, and stays beside the rail when you select its panel icon, **Keep the panel open**: see [Find your way around HQ](../getting-started/find-your-way.md).

To switch project, select the project's name **▾**, at the top of its panel or in the path above the page. The list opens to the right of the panel. Its first row is the project's space, which opens that space; then come **Find a project**, a search across every project you can see, **Pinned** (the projects you pinned) and **Recent** (the last three you opened, kept by HQ, so the same on every device), or **Your projects** before you have either. The project you are on is the highlighted row. Choosing a project opens it on the same section. Select anywhere outside, or press **Esc**, to close it with nothing changed.

![A project's sections in its panel beside the rail, opened on Overview](https://github.com/solution84-com/agenthix/releases/download/v0.3.0-rc.1/project-sections.png)

| Section | What it holds |
|---|---|
| **Overview** | How the project is going: see [The Overview](#the-overview) |
| **Conversations** | The conversations that worked in the project, **My conversations** and **My agent conversations** (see [Agents asking agents](runs-and-approvals.md#agents-asking-agents)). Select one to open it beside the page: see [The conversation beside your work](../getting-started/first-conversation.md#the-conversation-beside-your-work) |
| **Status update** | One page an agent writes about how the project is going: see [Status update](files-and-previews.md#status-update) |
| **Roadmap** | Its milestones and what is in them: see [Plan across projects](plan-across-projects.md#the-roadmap) |
| **Tasks** | See [Tasks](tasks.md) |
| **Boards** | See [Boards](boards.md) |
| **Sprints** | See [Sprints and the timeline](sprints-and-timeline.md) |
| **Events** | What happened and who decided it: see [Events](events.md) |
| **Workroom**, **Runs** | See [Starting work](starting-work.md), [The Workroom and Runs](workroom.md) and [Follow what agents are doing](runs-and-approvals.md) |
| **Routines** | See [Routines](../automation/routines.md) |
| **Files**, **Artefacts**, **Workspaces** | See [Files, workspaces and previews](files-and-previews.md) |
| **Knowledge** | See [Knowledge](knowledge.md) |
| **Members**, **Settings** | See below |
| **Vault** | The secrets and variables the project's workflows use: see [Vault](../workflows/secrets-and-variables.md) |

A Viewer and a Planner have the first part only: **Overview**, **Roadmap**, **Tasks**, **Boards** and **Sprints**.

On the right rail are your initials, which open a menu with **Your settings**, **Your space**, your **Organisation**, the theme, **Help and the guide** and **Sign out**; **Manage**, for administrators; your conversations; **Questions**, **Notifications** and **Runs**.

Below 1024 px there is no rail: **☰** opens one menu, where **Projects** has a second layer holding the project's sections, with **‹** to go back. Switching project there replaces that layer. See [On a phone](../getting-started/find-your-way.md#on-a-phone). The section is part of the address, so a link, a reload or Back returns you to it.

Your space's Overview and Settings are drawn as a project's place too, with the same menu, without **Sprints**, **Workroom**, **Members** and **GitHub**, and with **Agents** where a project has **Members**: see [Your space](../getting-started/first-conversation.md#your-space).

### The Overview

A project's **Overview** opens with four counts: **Need you**, **Running now**, **Late** and **Due this week**. Select one to
go to its list. While a sprint is running, the sprint takes the place of **Due this week**, with how much of it is done and the
days left. Below them, a list with nothing in it isn't shown:

- **Questions.** What an agent asks, and requests for an okay. Yours come first, what holds up work at the top. A badge
  says about how much work waits for your answer (**Blocks 6 h**), if any does, and another how long your agent thinks the
  answer takes you (**Takes 5 min**). Then those **Waiting for others**, with whom they wait for, and those **Answered** or **Withdrawn** by the agent, which found it no longer needed you.
- **Issues.** What stopped and needs a person, with the button that settles it: a run that failed (**Run again**, or
  **Dismiss**), a task with no agent (**Assign an agent**), a task whose words changed (**Review** or **Run**).
- **The sprint**, when one is running: its goal, how its tasks are spread, the days left and **Finish sprint…**.
- **Now.** What is in progress, with who has it and what its agent is doing, and what was done today. A task with subtasks shows
  how many are done.
- **Next.** Tasks not started, by due date, late ones first. With a sprint running these are the sprint's; a late or dated task
  outside it is marked **Not in this sprint**.
- **Milestones.** This project's, then other milestones we're part of, up to three each, the next one first. Each shows its
  date, the date it had before if it moved, how much of it is done, and how many tasks are at risk. Select one to open it;
  **Roadmap →** opens the rest.

On the right are the project's lead, its people and its agents, with what each agent is doing. A Viewer and a Planner see the
tasks and their dates, and nothing about runs.

## Personal projects

A personal project is a project only you see, for work of your own: a tax return, a side study, anything the
organisation has no part in.

1. Select **New project**, and under **Space** choose **Your space**.
2. Give it a **Name** and, if you like, a **Description**. Select **Create project**.

![The New project dialog with Just you chosen, a name and a description](https://github.com/solution84-com/agenthix/releases/download/v0.3.0-rc.1/personal-project.png)

You can make as many as you like. They are in **Your space**. **Personal** is the first, made with your account (it was called **My tasks**) and kept for as long as you are in
the organisation; the others are yours to delete from their **Settings**. Nobody can be added to a personal project, and
its **Settings** have no access, members or billing parts, and its **Overview** has no lead or people. Any agent can work in it, as you: with your own
agent settings, your Claude subscription if you have one, and your own list of which models may run. It keeps its own
files, apart from your space's.

Its **Agents** page lists the agents its tasks and routines can be given to: select **Add** to put any agent in the
organisation on the list, or **Remove** beside one to take it off. **Kernel** is on the list from the start. Only you change the list, and you can still
talk to any agent in the organisation there, whether it is on the list or not.

## Roles in a project

A project holds two things. Its **tasks** are the plan: tasks and their comments, milestones, boards, sprints, the timeline and the
roadmap. Its **work** is everything else: conversations, files, knowledge, agents, runs and what they produced. A person's role in
the project opens one or both. Their organisation role doesn't change it.

| | Viewer | Planner | Member | Admin |
|---|---|---|---|---|
| Sees the tasks and comments on them | Yes | Yes | Yes | Yes |
| Adds and changes tasks and milestones | | Yes | Yes | Yes |
| Sees and does the work: conversations, files, agents, runs and approvals | | | Yes | Yes |
| Manages its people and settings | | | | Yes |

**Which to give**

- **Member** for anyone who works on the project. It is what **Add members** starts on.
- **Planner** for someone who plans with you and doesn't need to see the work, such as a lead from another department.
- **Viewer** for someone who follows along and has a say in the comments.
- **Admin** for whoever decides who is in it and how it is set up. A project always has at least one.

If someone needs to read a file or a run's result, make them a Member. There is no role that reads the work and changes nothing. To
share one result with everyone who sees the task, use [Share as a comment](tasks.md#comments).

A few things follow:

- **The menu is shorter for a Viewer and a Planner.** They have **Overview**, **Roadmap**, **Tasks**, **Boards** and **Sprints**.
- **Work is never done for a Viewer or a Planner.** A task a Planner adds becomes the Member's who first gives it an agent, runs it or
  schedules it, and that Member answers its approvals.
- **A task runs on words a Member has read.** When a Planner changes what a task says, a start that was set for later waits until a Member
  or an Admin has looked: see [When a planned start waits for you](starting-work.md#when-a-planned-start-waits-for-you).
- **Taking the work away is immediate.** Someone made a Viewer or a Planner loses the conversations, files and runs at once, and those of their open
  tasks that have an agent or a run wait for someone else. HQ says so and asks first. A Member or an Admin chooses each one's owner on the task or on the
  project's **Overview**, and if the person works here again, **Keep it for** them is one press.
- **Nobody raises their own role.** An organisation admin who needs the work of a project
  [takes it over](close-move-and-take-over.md#take-over-a-project), which its people are told about.
- **A role in a space gives no project's work.** A space's admins and members have it only where a project's admins add them.

## Who can see a project's tasks

Under **Settings**, **Who can see its tasks** has three choices:

- **Only its people**: nobody else sees the project. It is never named or counted to anyone else, except that organisation admins see that it
  exists.
- **Everyone in** its space: the members of its space see its tasks and can comment, without being added. In Finance, this reaches
  Finance's members, not Dana in Shop.
- **Everyone in the organisation**: the same, for everyone.

The last two make each of those people a Viewer. Its conversations, files and runs are only for its Members and Admins, whichever you
choose. **Nobody joins a project by themselves**: its admins add people. Someone who sees the tasks without having been added reads
"You can see its tasks. To do the work, ask one of its admins to add you" on its **Overview**, and can open the admins' names there.

A new project starts with only its people. Changing the choice first says how many people will start or stop seeing the tasks, so you
can add anyone you want to keep. A personal project has no choice: only you see it.

## Add people, agents and teams

![A project's Members, with its teams, people and agents](https://github.com/solution84-com/agenthix/releases/download/v0.3.0-rc.1/project-members.png)

Open **Members**. It shows the project's teams, its people with their roles, and its agents. When others can see its tasks without being added, the last row says who, such as **Everyone in the organisation · Viewer**. Project administrators, and organisation administrators, select **Add members** and choose a tab:

- **People**: choose their role at the top (**Viewer**, **Planner**, **Member** or **Admin**; it starts on **Member**), search, and select **Add** beside them. **Invite them in Organisation ›** is there for someone new.
- **Agents**: select **Add** beside one. The first agent you assign becomes the project's default agent.
- **Teams**: select **Add…** beside one, then choose the team's role. It shows who joins and as what before you add it. See [Teams](../people/teams.md).

Change someone's role from the menu in their row, which says what each role allows. Select a person to open the tasks done on their behalf, or to remove them. Removing someone asks, first, who their open tasks are now done on behalf of, or whether to leave them waiting. Anyone can select **Leave this project** for themselves, unless they are its only administrator. Someone who is in only through a team is changed through the team.

## Filing projects under products and programs

A **product** is something your organisation makes or runs, and a **program** is a goal several projects work towards. Neither gives anybody access to anything, and neither is required.

A project names the products it works on, as many as it likes, in its **Settings** under **Products**: its administrators choose them, and its tasks can then say which of them they are for. See [Products](products.md).

A project is filed under one program. Organisation administrators make programs from **Organisation**, on the **Programs** card: select **New**, name it, and use **File a project** on its page to add projects. Or open a project's **Settings** and choose its **Program**.

## Project settings

Open **Settings**. Each part saves on its own, and people who can't change a part read its value as text, with the names of the administrators who can.

| Part | What it holds |
|---|---|
| **Name**, **Key**, **Description**, **Lead** | The key starts every task's number (`WEB-1`), and is fixed once the first task exists. The lead is shown on the Overview and has no extra rights |
| **Program** | The program the project is filed under: see above. Organisation administrators set it |
| **Products** | The products the project works on, in order. Project administrators set these: see [Products](products.md#choose-the-products-a-project-works-on) |
| **Space** | The space it is in, as a link. Organisation admins see **Move to another space…**: see [Move a project](close-move-and-take-over.md#move-a-project-to-another-space) |
| **Dates** | **Starts** and **Finishes**, each optional |
| **Who can see its tasks** | **Only its people**, **Everyone in** its space, or **Everyone in the organisation** |
| **Made** | The day the project was made |
| **Close project…** | Makes it read-only and keeps it; **Reopen** undoes it. Project admins only: see [Close a project](close-move-and-take-over.md#close-a-project) |
| **Default agent** | The agent a new conversation here starts with |
| **Execution Site** | Where it runs. Chosen when the project was made |
| **Models** | Which models may run in this project: a list that narrows the organisation's, for everyone working here, agents included. See [Which models may run](../your-tools/models.md#which-models-may-run). Shown only to project administrators |
| **Billing** | **AI cost billed to**, the billing profile this project's AI cost is charged to. Shown when the organisation has more than one. Only an organisation administrator changes it: see [Billing profiles and usage](../your-tools/billing-and-usage.md) |
| **Run time limit (minutes)** | Stops any run in the project after this long. It can only be tighter than the organisation's limit |
| **Archive finished tasks after** | How long a finished task stays in the lists before it is archived |
| **Delete** | **Delete project** removes it with all its tasks and boards, permanently. If a machine keeps an older copy of its files, that stays, and Agenthix says where. Only an organisation administrator can |
