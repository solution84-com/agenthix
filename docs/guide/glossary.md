---
title: Glossary
description: The words Agenthix shows, what each one is, where to find it and what else people call it.
sidebar:
  order: 10
---

Every word the screens show, in alphabetical order. Each entry says what the word is, where it is (the screen, and
its address in HQ, written after your HQ's own web address), and the other words people use for it. A place's
sections open from its panel and are part of the address, for example `?tool=files`.


## Admin

An organisation's administrator: a person who can look after the organisation's people, agents, providers and
settings. A person is an **Admin** or a **Member** of the organisation. Where: the person's page under **Manage › People** (`/admin/people`).
Also said: administrator, org admin, organisation admin.

## Agent

A worker defined once for the organisation, with its own instructions, permissions and memory. You give it work in
conversations and tasks. Where: **Agents** in the main navigation (`/agents`); organisation admins also manage them under **Manage › Agents** (`/admin/agents`).
Also said: bot, assistant, worker, AI.

## Agent conversation

A conversation an agent starts with other agents in the same project while it works on a task or a routine. They answer read-only, it stops after 20 exchanges, and it is yours alone. Where: **My agent conversations** in a project's **Conversations**. See [Agents asking agents](projects/runs-and-approvals.md#agents-asking-agents).
Also said: agents talking to agents, ask.

## AI

The page where an organisation admin sees where the organisation's AI comes from and what agents can do with it: **Your providers**, **What agents can do** and **Which models may run**. Where: **Manage › Models and billing › AI** (`/admin/ai`). See [The AI page](your-tools/providers.md).
Also said: Providers, Models, AI settings, model settings.

## Approval

A question a run asks a person when it wants to do something its permissions do not allow on their own. The run waits until someone answers **Approve** or **Deny**. Where: as a card in the conversation or on the task that asked, **Notifications** under **Needs you**, the project's **Workroom** under **Needs you**, and the **Runs** screen (`/runs`).
Also said: permission request, sign-off, ask, "needs you".

## Artefacts

What an agent makes in a conversation for you to open and improve together, such as a page, a document or a diagram. An artefact is kept with its conversation, opens full screen, and takes comments; a project can also keep [its own](projects/files-and-previews.md#artefacts-kept-by-the-project); **Copy to…** copies its files into a new folder, named after the artefact, inside a folder of a place you choose, as ordinary files. Where: its card in the conversation, **Your artefacts** (`/artefacts`), and **Artefacts** in a project.
Also said: artifacts, outputs, generated files, things the agent made.

## Asset

Anything installed in the Library: a skill, or a ready-made agent, task template or team. Each is one package with a name, a version and a history, checked when it came in. Where: **Library** (`/library`); an asset's own page is at `/library/<id>`. See [The Library](agents/library.md).
Also said: package, item, template (for an agent, task template or team), library item.

## At risk

A task that isn't done and is due after its milestone's date, and whatever that task is under. HQ works it out and says why; nobody sets it. Where: under **Due** on a task's page, on the roadmap, and in **Now** and **Next** on a project's **Overview**. See [Plan across projects](projects/plan-across-projects.md#set-what-it-is-all-for).
Also said: late, slipping, behind.

## Attachment

A photo or file a person adds to a message, kept with the conversation exactly as sent and deleted with it: PNG, JPEG, GIF, WebP, PDF or text, up to 10 MB each and six to a message. It opens full screen, takes comments, and **Copy to…** makes a lasting copy in a place's **Files**. Where: **Photos and files · n** in a conversation's **⋯** menu. See [Files in conversations](projects/files-in-conversations.md).
Also said: photo, picture, upload, attached file.

## Backlog

The first task state: work that is wanted but not yet committed to. A new task starts here, and moving it to **To do** is deciding to do it. Where: **Backlog** is a column on the **Task state** board and a card on **Tasks** (`/projects/<key>?tool=tasks`). See [Tasks](projects/tasks.md#backlog).
Also said: ideas, someday, parking lot, unplanned.

## Billing profile

A name that says who the cost of using models belongs to, such as the organisation or a client. Where: **Manage › Models and billing › Billing profiles** (`/admin/billing-profiles`).
Also said: cost centre, billing account, who pays.

## Blocked by

The tasks a task waits on, in any project. It is a note for people: it holds no run. Where: a task's details, and **Flow** on the roadmap. See [Plan across projects](projects/plan-across-projects.md#say-what-waits-on-what).
Also said: depends on, dependency, waits on, blocker.

## Board

A saved way of looking at a project's tasks, in columns. It never owns a task: the same task shows on every board that fits it. Two are built in, **Task state** and **Execution**; others show one task type's columns or a custom field's options, with an optional filter. Where: **Boards** in a project (`/projects/<key>?tool=boards`), or all boards together at `/boards`. See [Boards](projects/boards.md).
Also said: kanban, task board, view, saved view.

## Branch

One piece of work on a code workspace, with a working copy of its own that an agent changes and you review. A conversation's or a task's work makes it, the first time it changes the workspace. Where: the branch select in the workspace view. See [Code workspaces and branches](projects/code-workspaces.md).
Also said: working branch, worktree.

## Chat

On the right rail, the conversation you were last in, beside the page. On a phone, **Chat** in the menu opens your conversations' list. The old address `/chat` opens **Conversations**, the one list of your conversations, maximised. Where: the right rail; on a phone, the menu behind **☰**.
Also said: messages, talk to the agent, my conversations.

## Chip

A file, folder, task or attachment named in a message, shown as a small piece with an icon, a name and what kind it is. Select it to open what it names. Where: in conversations, and in the message box after **Mention** or `@`. See [Files in conversations](projects/files-in-conversations.md).
Also said: file link, mention, reference, tag, pill.

## Column

A column of a [board](projects/boards.md). On a type's board there is one for each of the type's statuses; on others they are the task states, a field's options or what agents are doing. What a task has is a **Status**. Where: a board's **Columns** menu.
Also said: lane, swimlane.

## Comment

A note people leave for each other. On a **task** it belongs to a topic with one line of replies, and everyone who sees the task reads it: see [Tasks](projects/tasks.md#comments). On a part of a **file**, an artefact, or a photo or file in a conversation, it is seen by everyone who sees what it is on, and **Mention** puts it in the message box to send to an agent: see [Comments](projects/comments.md). Where: **Comments** on a task's page, and **Comments · n** in a file's bar.
Also said: review comment, pin, annotation, feedback, discussion, thread.

## Computer

An isolated Linux machine that a project's agents share to build, run and test an app. It starts with a copy of the project's repositories, and its work comes back as branches. Where: **Computers** in the project's menu; organisation admins turn them on in **Manage › Settings › Computers** (`/admin/settings/computers`). See [Computers](projects/computers.md).
Also said: virtual machine, VM, sandbox, dev box, shared computer.

## Connection

A way for a tool outside Agenthix, such as your own Claude Code, to work in HQ as you, with only the permissions you turn on. Where: **Settings › Devices and connections › Connections** (`/settings/connections`).
Also said: MCP, API access, token, connect Claude Code.

## Conversation

A talk with an agent, in your space, a project or on a task. It opens in **Chat**, beside the page, and stays there as you move around HQ. The lit item on the right rail, or ⌘J, hides the panel and brings it back, and **⤢** in its header makes it the page. Where: beside every page, and listed in **Conversations** on the right rail (with its agents, Archived and Select in **⋯**) or in a project's **Conversations**.
Also said: chat, thread, session (for a task's transcript), message.

## Cover

The wide band across the top of an agent's, a person's, a team's or the organisation's page. HQ draws one from a pattern and two colours, or you upload your own. Where: **Change cover** on the page's header. See [Pictures and covers](agents/pictures-and-covers.md).
Also said: banner, header image, background.

## Custom field

An extra single-choice field a project defines for its tasks, such as **Area**. It gives a way to look at tasks on a board, and never changes a task's state. Where: **Settings › Custom fields** in a project. See [Tasks](projects/tasks.md#task-types-and-custom-fields).
Also said: field, label, tag, property.

## Demo

The public copy of HQ you can try without installing anything: a shared sample organisation whose agents' answers, runs and voice are scripted, and which resets every 6 hours. Where: the demo's own address; its sign-in page has one **Enter the demo** button. See [Trying the demo](getting-started/trying-the-demo.md).
Also said: live demo, sandbox.

## Draft

An unpublished edit of a skill. No agent sees a draft; publishing it makes the next version. An agent can write a draft, and a person publishes it. Where: the skill's editor (`/library/<id>/edit`), a **Draft** state on its row in the **Library**, and a **Draft of** card in a conversation. See [Write and edit a skill](skills/write-and-edit.md).
Also said: work in progress, unpublished change, saved draft.

## Epic

A task type every project has, for a larger piece of work with tasks under it. It is a label: an epic is a task like any other and can be run. Where: a task's **Type**; filter **Tasks** by it. See [Tasks](projects/tasks.md#types-and-statuses).
Also said: theme, goal, big task.

## Events

What happened in a project and who decided it, newest first: decisions, releases, incidents and changes of plan that people and their tools add, and the changes to milestones, sprints and members that HQ adds by itself. Where: **Events** in a project's menu (`/projects/<key>?tool=events`). See [Events](projects/events.md).
Also said: decision log, history, activity, audit, timeline of changes.

## Execution Site

The machine that runs agents, in containers, and keeps the files of the places it serves. It connects out to HQ and has no web page of its own. Where: **Manage › Where work runs › Sites** (`/admin/where-work-runs`).
Also said: site, server, runner, worker machine, where work runs.

## Execution state

What an agent is doing with a task now, set by the system from its latest run: **Not started**, **Waiting**, **Running**, **Needs you**, **Failed** or **Finished**. It is separate from the task state. Where: the ring on the agent's picture, the task's header, and the **Execution** board. See [The Workroom and Runs](projects/workroom.md).
Also said: run state, run status.

## Files

The documents of a project, or of your space, that agents write and people read, opened in place and downloadable. See [Open and download files](projects/open-and-download-files.md). Where: **Files** in a project (`/projects/<key>?tool=files`) or in **Your space** (`/space?tool=files`).
Also said: documents, folder, attachments, project files.

## File viewer

Where a file opens when you select it where it is mentioned: a piece in a conversation, a file of a task, a link in a task's description or a page. It fills the window, with **Close**, **Comments · n**, **Download**, **Chat** (the conversation beside the file) and **⋯** (**Copy link**, **Show in Files**, **Mention**) in its bar. In **Files** a file opens in the tool itself, the folders folded away; **▤** shows them again. See [Open and download files](projects/open-and-download-files.md#open-a-file). Where: over any page, its address ending in `open=…`.
Also said: full-screen view, preview, open file.

## Files of a task

What a task's runs wrote in the task's own folder: notes, outputs and drafts. They open full screen, and **Upload** adds more. Where: the **Files** tab on a task's page. See [A task's files](projects/task-files.md).
Also said: working files, task folder, outputs, run files, files the agent wrote.

## Fleet Console

The separate screen where fleet admins add sites, plan upgrades and watch backups. It opens only on the machine HQ runs on. Where: on that machine's own address, not in HQ.
Also said: console, fleet admin portal, host management.

## Flow

The roadmap drawn as what waits for what, ending at each milestone; cards with no link fold into one line. Where: **Flow** beside **Cards** on the **Roadmap** (`/roadmap?view=flow`). See [Plan across projects](projects/plan-across-projects.md#the-roadmap).
Also said: dependency graph, network, PERT chart.

## General

The team space HQ made when spaces came, holding every project that was not personal. Its admins are the organisation's admins and everyone in the organisation is a member, until an organisation admin makes other spaces and moves projects into them. Where: **Spaces** (`/spaces/general`). See [Spaces and Your space](projects/spaces.md).
Also said: the default space, the main space.

## Home

The first screen after you sign in, with your questions, what stopped, what is in progress and what is next, and ways to begin with the built-in agent. Where: **Home** (`/`).
A conversation also has a home, a project or its starter's own space: see [The home](projects/shared-conversations.md#the-home).
Also said: dashboard, start page, landing page.

## HQ

Your organisation's home in Agenthix: its people, projects, agents, boards and tasks, and who may do what. It is the only part people open in a browser. Where: your organisation's own web address.
Also said: headquarters, the platform, the app, the web app, the control plane.

## Initiative

A task type every project has, often used for what several projects do together. It is a label: an initiative is a task like any other. Where: a task's **Type**. See [Tasks](projects/tasks.md#types-and-statuses).
Also said: program of work, big goal, theme.

## Install script

A script a package runs when it installs. Agenthix turns them off in every agent command, and runs those of packages that pass a fixed rule, or that a person allows. Where: a card in a branch's thread, **Allow**. (A live preview's strip will ask the same question; live previews are not available yet.)
Also said: postinstall script, lifecycle script.

## Keep open

The panel icon at the top of a panel. It keeps the panel beside the rail while you work, and its label then reads **Let the panel float**. It is not a pin. Where: the header of every panel, from a window 1280 px wide. See [Find your way around HQ](getting-started/find-your-way.md).
Also said: dock the panel, pin the menu, keep the menu open.

## Kernel

The agent every new HQ comes with, which helps you use Agenthix. Where: **Agents** (`/agents`); it answers in **Home**'s starting suggestions and in a new conversation.
Also said: the built-in agent, the default agent, the helper, the assistant.

## Knowledge

What a place shares, as pages in sections: its processes, decisions, reference and anything else people and agents there need to look up, with properties such as a decision's status or date. There is the organisation's, each project's and Your space's, and agents also search this guide. Agents search it when they need it and change a page only when asked; nothing in it is read on every run. Where: **Knowledge** in a project (`/projects/<key>?tool=knowledge`), in **Your space** (`/space?tool=knowledge`) and in the organisation (**Knowledge** under **The workplace** on the **Organisation** page, `/org/knowledge`). See [Knowledge](projects/knowledge.md).
Also said: wiki, notes, docs, know-how, how we do things.

## Library

The list of what your organisation has installed for its agents: skills, and ready-made agents, task templates and teams. Each item is checked when it comes in and stays at its version until someone updates it. Where: the **Library** card on the **Organisation** page (`/library`; `/skills` opens it filtered to skills). See [The Library](agents/library.md).
Also said: templates, starter kit, marketplace, gallery, skill library, shelf.

## Library maintainer

A member an administrator names to look after the Library without being an administrator: they create, edit and publish skills, accept updates, return to an earlier version and review proposals aimed at the organisation. Choosing which agents have a skill, removing, the trust settings and naming maintainers stay with administrators. Where: **Manage › Settings › Library and skills** (`/admin/settings/library`). See [Library and skills settings](skills/library-settings.md#library-maintainers).
Also said: maintainer, skill owner, skill editor.

## Linked file

A file that is the same file as one somewhere else on the machine (a hard link). Agenthix lists it but does not open it, because it can't be sure the other name is safe to show you. The file says so, with **Ask the agent**, which puts a request to save it again as an ordinary copy in the message box. Where: an open file in **Files**, a workspace or a task. See [Open and download files](projects/open-and-download-files.md#a-file-that-cant-be-opened-for-your-safety).

## Live preview

Not available yet: to see an app run today, ask for it on a [Computer](projects/computers.md#open-an-app-that-runs-on-it), which has its own **Open preview**. A live preview will be a running copy of the app a branch is building, shown in the middle of the workspace view while the agent keeps working. Where: **Live preview** in the left panel of a code workspace (`/workspaces`), and **Live previews on this site** on a site's page in the Fleet Console.
Also said: preview, test site, running app.

## Manage

**Manage organisation**, the admin area, where organisation admins look after the organisation, inside HQ with both rails, its menu in the panel beside the left rail. Where: **Manage**, on the right rail, for organisation admins (`/admin`); pressed again while lit, it goes back to where you were.
Also said: admin, admin area, organisation settings, administration.

## Members

The people, agents and teams that belong to a project, each with a role there: Viewer, Planner, Member or Admin. A conversation has its own members too, each an admin or a member: see [Conversations with other people](projects/shared-conversations.md#who-is-in-a-conversation). Where: **Members** in a project (`/projects/<key>?tool=people`), and **Members** in a conversation's **⋯** menu.
Also said: team members, collaborators, who is in this project, access.

## Memory

What agents remember about you, saved by an agent as a Fact or a Rule, so that you do not repeat yourself. You promote or forget one; you do not write one. Where: **Settings › Memory** (`/settings/memory`) and an agent's **Memory**; the organisation's under **Manage › Settings › Memory** (`/admin/settings/memory`).
Also said: remember this, what the agent knows about me, preferences, forget.

## Mention

Putting a file into the message you are writing. Select **Mention** in an open file's **⋯**, or type `@` in the message box and choose a file. It becomes a chip, and the agent receives the file's path. Where: **⋯** on an open file, and the message box of a conversation. See [Files in conversations](projects/files-in-conversations.md).
Also said: @, attach, reference a file, tag a file, link a file.

## Milestone

What a project is aiming for, with a date if it has one. Tasks of any project can be due for it, and it can be released. Where: the **Roadmap**, a task's **Milestone**, and its own page (`/milestones/<key>`). See [Plan across projects](projects/plan-across-projects.md#set-what-it-is-all-for).
Also said: release, deadline, target, goal.

## Models

The AI models agents think with, and which ones may run. Where: **Manage › Models and billing › AI**, under **Which models may run** (`/admin/ai#which-models-may-run`), and your own list under **Settings**.
Also said: LLM, AI model, which model, Claude, GPT.

## Notifications

The bell on the right rail, listing what waits on you under **Needs you** and what has passed under **Earlier**. Where: the right rail (on a phone, the bar at the top), on every page.
Also said: alerts, inbox, bell, what needs me.

## Operational

Work that has to be done whatever the plan says, such as a patch, a certificate or a backup, so it counts toward no milestone. Where: a task's **Milestone**, and **Operational** on the **Roadmap**, which opens a page of every piece of it, open and done. See [Plan across projects](projects/plan-across-projects.md#operational-work).
Also said: maintenance, upkeep, unplanned work, business as usual.

## Organisation

Everyone who can sign in to your HQ, and what they share: projects, agents, products and settings. Where: your organisation's **Overview** (`/org`).
Also said: org, company, everyone.

## Overview

How a project is going: its questions, its issues, what is in progress and next, and its milestones, with its lead, people and agents. Where: the first section of a project (`/projects/<key>`). See [The Overview](projects/projects.md#the-overview).
Also said: dashboard, project home, summary.

## Page

One entry in Knowledge: a title, a one-sentence description, tags and text, and any properties of the team's own. Where: a place's **Knowledge**, in a section (`/projects/<key>?tool=knowledge&page=<name>`).
Also said: article, note, doc.

## Panel

The list beside the rail for the place you chose: the sections of a project, the pages of a space, or the boards, tasks, artefacts, workspaces, routines or workrooms you pinned and opened, newest first, with a search over all of them. It floats when you rest the pointer on a place, unless a panel is kept open, and stays open when you select **Keep the panel open**. Where: beside the rail. See [Find your way around HQ](getting-started/find-your-way.md).
Also said: side menu, place menu, side bar.

## Parent

The one task that a task is part of, in any project. The task is then its **subtask**. Where: **Parent** in a task's details, and a column of **Tasks**. See [Plan across projects](projects/plan-across-projects.md#break-a-task-down).
Also said: parent task, belongs to, under.

## Permissions

What an agent may do on its own and what needs a person's approval, set for the organisation, per project and per person. Where: **Permissions** on an agent's page, and in **Manage › Settings › Tool risk rules** (`/admin/settings/risk-rules`).
Also said: allowed actions, access, guardrails, what the agent can do, risk rules.

## Personal

The default project in **Your space**, made with your account, for your own tasks, files and conversations. It was called **My tasks**, and can't be closed or deleted. **Your tasks**, the list of tasks you own across projects, is a different thing. Where: **Your space** (`/space`).
Also said: My tasks, my default project.

## Personal project

A project only you see, for work of your own. It is a place of its own, like any project: its own files, tasks and knowledge, separate from Your space and from your other personal projects. Where: **Your space**, made with **New project**, choosing **Your space** as its space (see [Personal projects](projects/projects.md#personal-projects)).
Also said: my project, private project, side project.

## Picture

The round avatar of an agent, a person, a team or the organisation. HQ draws one from a look (a robot, a face, a symbol or initials), or you upload your own. Where: **Change** beside it on the page's header. See [Pictures and covers](agents/pictures-and-covers.md).
Also said: avatar, profile picture, photo, icon.

## Pinned

Projects, agents and team spaces you have pinned, to keep them in your list. A pin keeps something in your list; it never keeps a panel open (see **Keep open**). Pinned projects come first on the Projects screen and in a project's switcher, pinned spaces come first in the space switcher, and pinned projects come first on Home and show in the chat bar. Where: the pin right of a space's, a project's or an agent's title on its page, the pin on a project's card, the pin that appears on a row in a switcher when you point at it, and **Pinned** on the Projects screen.
Also said: favourites, bookmarks, shortcuts.

## Place

A project, **Your space** included. A conversation has a home place, and an agent works there unless someone asks for another place, run for the person who asked with only the access they have there. Where: the second line of a conversation's header, and **Where** when you start one. See [Conversations with other people](projects/shared-conversations.md#the-home).
Also said: area, project, where we are.

## Planner

A role in a project: adds and changes its tasks and milestones, and can't see its conversations, files or runs. Where: **Members** in a project. See [Roles in a project](projects/projects.md#roles-in-a-project).
Also said: project manager, coordinator, plan-only access.

## Product

Something your organisation makes or runs. A product can sit under another; a project names the products it works on, and a task the ones it is for. It gives nobody access. A product no longer worked on is **Retired**. Where: the **Products** card on your organisation's page (`/products`; a product at `/products/<slug>`), a project's **Settings**, a task's details, and the roadmap's **View** panel. See [Products](projects/products.md).
Also said: offering, line of business, component, area.

## Product tree

A product with nothing above it, and every product under it, such as Shop with Storefront and Checkout. Where: the left of the **Products** page (`/products`). See [Products](projects/products.md).
Also said: product hierarchy, product family, portfolio.

## Program

A goal several projects work towards; projects can be filed under it. Where: the **Programs** card on your organisation's **Overview** (`/programs`).
Also said: program, campaign.

## Progress

How many tasks are done of all those beneath a task, or in a milestone, at every level. Where: a task's and a milestone's page, and their cards. See [Plan across projects](projects/plan-across-projects.md#how-far-it-is).
Also said: completion, percent done.

## Project

A shared place for one piece of work, with its boards, tasks, files and members. Where: **Projects** (`/projects`) and each project's page (`/projects/<key>`).
Also said: job, piece of work.

## Proposal

A skill, or a change to one, that an agent or a person offers for someone else to accept. It waits for review and reaches no agent until it is accepted. Where: **Review** at the top of the **Library**, **Waiting for review** (`/library/proposals`), a project's **Skills**, and a **Proposed skill** card in a conversation. See [Use skills in a conversation](skills/use-skills-in-conversations.md#review-what-is-proposed).
Also said: suggested skill, request to add a skill, submission.

## Provider

A company or service that supplies models or voices to the organisation, such as Anthropic or OpenAI, with its key. Where: setup's AI step, and **Manage › Models and billing › AI**, under **Your providers** (`/admin/ai#providers`). See [Get an API key](your-tools/get-an-api-key.md).
Also said: API key, vendor, LLM provider, model account, STT, TTS, AI step.

## Rail

The narrow strip of icons down the left edge, holding the places you work in: Home, Spaces, Roadmap, Projects, Boards, Your tasks, Your artefacts, Workspaces, Routines, Workrooms and Agents. Down the right edge, **the right rail** holds you, Manage, Chat, Conversations, New conversation, Questions, Notifications and Runs. On a phone both are one menu behind **☰**. Where: the left and right edges. See [Find your way around HQ](getting-started/find-your-way.md).
Also said: side bar, navigation, menu.

## Rank

A task's place in the project's one order. Every board sorts by it, and dragging a card on any board changes it. It is the order an agent follows when started. It is never shown as a number. Where: the order of **Tasks** sorted by **Rank**, and **Move to top** on a task. See [Tasks](projects/tasks.md#one-order-for-the-whole-project).
Also said: order, priority order, position.

## Recently deleted

The pages deleted from a place's Knowledge in the last 30 days, each with who deleted it and when it will be removed. **Restore** brings a page back; **Delete permanently** removes it at once. Where: **Recently deleted** at the foot of the sections in **Knowledge** (`?tool=knowledge&view=deleted`).
Also said: trash, bin, deleted pages, recycle bin.

## Relay

The part of HQ that carries files to your browser, so that no file passes through HQ's own server. It runs with HQ. If it stops, files can't be opened until it answers, and a file says so by name, for example "hq-box · HQ's relay isn't answering". Where: named in the message on a file that can't be opened, and on the Fleet Console's **HQ** page (fleet admins). See [Open and download files](projects/open-and-download-files.md#when-a-file-cant-be-opened).
Also said: file server, files host, file relay.

## Release

Saying that a milestone is out. Its tasks stay as they are, and it can't be changed until it is reopened. Where: **Release** and **Reopen** on a milestone's page. See [Plan across projects](projects/plan-across-projects.md#a-milestones-page).
Also said: ship, close a milestone, launch.

## Retired

A product no longer worked on. It keeps its history and everything that names it, and isn't offered to add to a project or a task. Where: a product's **Status** in its settings, and **Retire** when deleting a product in use (`/products`). See [Retire or delete a product](projects/products.md#retire-or-delete-a-product).
Also said: sunset, archived product, discontinued.

## Roadmap

Every milestone with its epics and initiatives, the next one first, by project or by date, and those with no milestone; as cards, or as a flow of what waits for what. Where: **Roadmap** in the rail (`/roadmap`) and in a project (`/projects/<key>?tool=roadmap`). See [Plan across projects](projects/plan-across-projects.md#the-roadmap).
Also said: plan, schedule, Gantt, release plan.

## Routine

A schedule, an agent and instructions: each time the schedule comes round, the agent does one run, such as a weekly summary. It is not tied to a task, and it runs on behalf of the last person who changed it. Where: **Routines** in a project (`/projects/<key>?tool=routines`), and in the rail (`/routines`). See [Routines](automation/routines.md).
Also said: recurring job, schedule, cron, repeating job.

## Run

One go an agent has until it hands back: a task's run, a reply in a conversation, or a routine's run. A person or an agent starts it; nothing starts by itself. Where: the **Runs** button beside the notifications bell, the project's **Workroom**, and the **Runs** history (`/runs`). See [The Workroom and Runs](projects/workroom.md).
Also said: job, execution, session, what the agent is doing, process.

## Secret

A key, password or token a project or person keeps for workflows, stored encrypted and never shown again once saved. Agents see its name, never the value. Where: the **Secrets** tab of the **Vault**, in a project (`/projects/<key>?tool=secrets`) or **Your space** (`/space?tool=secrets`).
Also said: API key, password, credential, token, environment variable (for a variable, see **Variable**).

## Section

A folder of pages in Knowledge, which can hold other sections, such as `processes` or `decisions`. It is not one of a project's sections in the rail, such as **Tasks** or **Files**. Where: the tree beside the pages in **Knowledge**.
Also said: folder, category, topic, chapter.

## Set aside

A skill that is not used because the same skill from a higher level is used instead, or because an organisation's copy took its place. It stays listed with the reason. Where: **Set aside** on an agent's **Skills**, and on a row in the **Library** or a place's **Skills**. See [Give agents skills](skills/index.md#where-skills-come-from).
Also said: overridden, shadowed, disabled, replaced.

## Settings

Your own settings: profile, appearance, conversations, your Claude subscription, memory, devices and sign-in. Where: **Your settings** in the menu behind your name (`/settings`).
Also said: preferences, my account, profile, options.

## Share

Copying a message or artefact from a part of a conversation only some people can read into the whole conversation, after a preview, under your name. Where: **Share…** under a message, and in an artefact's **⋯**. See [What each person sees](projects/shared-conversations.md#what-each-person-sees).
Also said: share into the conversation.

## Signed

A package with a signature that matches it, so HQ can tell who published it and that it was not changed on the way. A signature never says a package is safe. Where: the install dialog on **Library › ＋ Add**, and **Signed by** on a row in the **Library**. See [Add a skill](skills/add-a-skill.md#what-the-check-says).
Also said: verified, trusted publisher, signature.

## Skill

A written routine an agent follows for one kind of job, in a folder with a `SKILL.md` file. An agent uses a skill when it has it, or when you pick it with `/` in a message. Where: **Library** (`/library?type=skill`), a project's or Your space's **Skills** (`/projects/<key>?tool=skills`, `/space?tool=skills`) and an agent's **Skills**. See [Give agents skills](skills/index.md).
Also said: playbook, instructions, how-to, recipe, slash command.

## Space

A group of projects: a department's, a product line's or one person's. A space owns nothing a project owns, and being in one gives no project's work. A team space is made by an organisation admin and has admins and members; **Your space** has only you. Where: **Spaces** in the rail (`/spaces`; a space at `/spaces/<key>`, with **Overview**, **Projects**, **People** and **Settings**). See [Spaces and Your space](projects/spaces.md).
Also said: team space, department, group of projects.

## Sprint

A numbered stretch of time in the project's one series of sprints. A task is in at most one. Where: **Sprints** in a project (`/projects/<key>?tool=sprints`). See [Sprints and the timeline](projects/sprints-and-timeline.md).
Also said: iteration, cycle, time box.

## Status

Where a task stands in its type's own steps, such as **Reported** or **Fixed**. Each status sits in one task state. Where: **Status** in a task's details, and a column and filter of **Tasks**. See [Tasks](projects/tasks.md#types-and-statuses).
Also said: column, stage, step, state.

## Status update

One page an agent writes and designs about how a project is going, for everyone who works in it. Yours, in **Your space**, is across your projects and only you see it. Where: **Status update** in a project's menu. See [Status update](projects/files-and-previews.md#status-update).
Also said: status report, progress report, project update.

## Steer

A message sent into a run that is going, to change what it does, from a task's page. The run stays its starter's. Where: **Steer** beside **Stop** on a task. See [Steer a run](projects/runs-and-approvals.md#steer-a-run).
Also said: redirect, nudge, tell the agent mid-run.

## Subtask

A task that is part of another, its **parent**. It can be in another project, and can have subtasks of its own. Where: **Subtasks** on a task's page. See [Plan across projects](projects/plan-across-projects.md#break-a-task-down).
Also said: sub-task, child task, checklist item.

## Task

A piece of planned work with a type, a status and a place in the project's order, given to an agent or a person, with its own comments, conversation and runs. It can have subtasks, in any project. Where: **Tasks** in a project (`/projects/<key>?tool=tasks`), and every task of yours at `/tasks`.
Also said: ticket, card, to-do, issue, job.

## Task state

Where a task stands in the plan: **Backlog**, **To do**, **In progress** or **Done**. It is the state its status sits in and is the same in every project. Where: a card on **Tasks**, and the **Task state** board. See [Tasks](projects/tasks.md#what-a-task-has).
Also said: stage, progress.

## Task template

A Library item holding task types with their statuses, custom fields with their options, or both. Adding it to a project copies them in. Where: **Library** (`/library?type=task-template`). See [The Library](agents/library.md#task-templates).
Also said: board template, template.

## Task type

A kind of work in a project, such as **Task**, **Bug** or **Epic**, with its own statuses. It is a label and never limits what a task can do. Every project has **Task**, **Epic** and **Initiative**. Where: **Settings › Task types** in a project. See [Tasks](projects/tasks.md#types-and-statuses).
Also said: issue type, kind, category.

## Team

A group of people who can be added to a project together. Where: **Teams** (`/org/teams`); admins also at `/admin/teams`.
Also said: group, department.

## Topic

A first comment on a task with its replies, resolved when it is settled. Where: **Comments** on a task's page. See [Tasks](projects/tasks.md#comments).
Also said: thread, discussion, conversation about a task.

## Trusted package scopes

The npm scopes, such as `@fernhill`, whose packages may run their install scripts without the usual checks, wherever an agent installs packages. Where: **Organisation** > **Settings** (an Admin).
Also said: trusted scopes.

## Ungrouped tasks

The tasks of a milestone, or of none, that are in no epic or initiative, as one card on the roadmap, with how many are done. Where: last under each milestone and under **No milestone** on the **Roadmap**; the second list on the milestone's page, or a page of their own for those with no milestone. On either you can give them a parent. See [Plan across projects](projects/plan-across-projects.md#the-roadmap).

## Unsigned

A package that came with no signature, so nobody vouches for who made it. HQ marks it **Unsigned**; installing one needs you to read it first, and an administrator can turn them away. Where: the install dialog and a row's state in the **Library**; **Manage › Settings › Library and skills**. See [Add a skill](skills/add-a-skill.md#what-the-check-says).
Also said: no signature, unverified.

## Usage

What models and voices have cost, month by month, by billing profile. Where: **Manage › Models and billing › Usage** (`/admin/usage`).
Also said: spend, cost, bill, tokens used.

## Variable

A plain named setting, such as a host name, that a project or person keeps for workflows. Its value is shown to everyone in the place and to agents. Never put a secret in one. Where: the **Variables** tab of the **Vault** (`/projects/<key>?tool=secrets`).
Also said: environment variable, setting, config.

## Vault

The section of a project, of **Your space** and of a personal project that holds its secrets and variables, in two tabs. Where: **Vault** in the place's menu (`/projects/<key>?tool=secrets`, `/space?tool=secrets`). See [Vault](workflows/secrets-and-variables.md).
Also said: secrets and variables, keys, credentials.

## Version

One finished piece of work on a code workspace's `main`, numbered from the first (*v1*, *v2*, …). **Merge into main** makes one, and **Restore** makes a new one from an older one. Where: **Git** in the workspace view, with `main` chosen. See [Code workspaces and branches](projects/code-workspaces.md#mains-versions).
Also said: commit on main, release.

## Viewer

A role in a project: sees its tasks and comments on them, and nothing of its conversations, files or runs. Everyone a project's tasks are open to is a Viewer of it. Where: **Members** in a project. See [Roles in a project](projects/projects.md#roles-in-a-project).
Also said: read-only, guest, follower.

## Voice

Speaking with an agent aloud, and agents speaking back. Where: the call button in a conversation; its providers under **Manage › Models and billing › AI** (`/admin/ai`).
Also said: voice call, talk, speech, dictation, text to speech, speech to text.

## Web search

An agent searching the web. Claude Code agents search on their own with Anthropic's search; OpenCode agents search through Exa, with the organisation's key, added with **Add a key**. Where: the **Web search** line of **What agents can do** (`/admin/ai#web-search`). See [Web search](your-tools/providers.md#web-search).
Also said: search, Exa key, internet search.

## What agents can do

The list of **Thinking**, **Hearing**, **Speaking** and **Web search**, each with what agents use for it and whether agents can do it. Where: setup's AI step, and **Manage › Models and billing › AI** (`/admin/ai#what-agents-can-do`). See [The AI page](your-tools/providers.md#what-agents-can-do).
Also said: capabilities, defaults, default models, LLM, STT, TTS, voice and listening.

## Who can see its tasks

A project's choice of who sees its tasks, and can comment on them, without being added: **Only its people**, **Everyone in** its space, or **Everyone in the organisation**. It never gives its conversations, files or runs. Where: a project's **Settings**, and **New project**. See [Who can see a project's tasks](projects/projects.md#who-can-see-a-projects-tasks).
Also said: access, visibility, private, public, open to the space, open to the organisation, who can find it, space-only.

## Workflow

A named set of steps, each running in a container of its own with only the secrets that step names. An agent proposes it and a person approves each version before it can run. Where: **Workflows** in a project or **Your space** (`/projects/<key>?tool=workflows`); one workflow at `/workflows/<id>`.
Also said: pipeline, script, automation (loosely), job, GitHub action.

## Workroom

A project's agents at work, as one card each: what it is doing, what it has in line, what it finished and what needs you, with **Start** and **Stop** on each. Where: **Workroom** in a project (`/projects/<key>?tool=workroom`). **Workrooms** in the rail (`/workrooms`) shows every project's on one page. See [The Workroom and Runs](projects/workroom.md).
Also said: command centre, dashboard, live view.

## Workspace

A project's working copy of its code, kept on its Execution Site, where agents build and run things. With Git on it is a code workspace: see [Code workspaces and branches](projects/code-workspaces.md). Where: **Workspaces** in a project (`/projects/<key>/workspaces`), and all of yours at `/workspaces`.
Also said: repo, checkout, code, working folder, sandbox.

## Your space

Your own space, the one that has only you in it. It holds **Personal**, your default personal project, drawn like a project with an Overview, Settings and the Vault: Chat, your own tasks, Files and Knowledge, and your other personal projects. Only you see it, organisation admins included. Reached from **Spaces**. Any other personal project of yours is a place of its own, with its own files and knowledge. Where: **Spaces** in the rail, then **Your space** (`/space`, its Projects at `/space/projects`; its conversations at `/chat`). See [Spaces and Your space](projects/spaces.md#your-space).
Also said: my space, personal space, my stuff, private space, my files, my area.
