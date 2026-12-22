---
title: Spaces and Your space
description: Find your way around spaces, which group an organisation's projects, and see what each kind of person sees in one.
sidebar:
  order: 2
---

A **space** groups projects: a department's, a product line's, or one person's. A space owns nothing that a project owns. Each project is the **trust boundary**, which means its files, its agents, its credentials and the list of who may work in it belong to the project alone. Being in a space never gives you a project's work. It does let you see the tasks of the projects whose admins opened them to the space.

Every project is in exactly one space. There are two kinds:

- **A team space**, such as Shop, Finance or Leadership. An organisation admin makes it and appoints its **admins**, who add its people and create its projects. Its people are its **space members**.
- **Your space**, your own place. It has exactly one person: you. It holds **Personal**, the default project made with your account, and your other [personal projects](projects.md#personal-projects). Nobody else sees it, organisation admins included.

An organisation that had projects before spaces came gets one team space, **General**, holding every project that was not personal. Its admins are the organisation's admins and its members are everyone in the organisation, so nobody lost sight of a project they could see. Only its admins, and so only organisation admins at first, create projects in it, until an organisation admin makes team spaces and moves projects into them: see [Move a project to another space](close-move-and-take-over.md#move-a-project-to-another-space).

The examples on these pages use an organisation called Fernhill, with the spaces Shop, Finance and Leadership. Sam and Priya are Finance's admins, Dana works in Shop, and Robin is an organisation admin.

## Reach a space

Select **Spaces** in the rail, under **Chat**. It opens the space you were last in, or **Your space** the first time, and its panel beside the rail: see [Find your way around HQ](../getting-started/find-your-way.md#the-spaces-and-projects-panels). The panel starts with its space's name and **▾**: select it to switch space; the list opens to the right of the panel. The list shows **Pinned** first: Your space, then the spaces you pinned, in the order you pinned them. Under **Recent** are the last three spaces you opened that you haven't pinned (kept by HQ, so the same on every device). **All spaces** at the foot lists every team space. Once there are eight spaces, a search box appears, which finds any space you can see.

To pin a space, point at it in the switcher and select the pin that appears; on a pinned space it is the crossed-out pin, which unpins it. A pin keeps the space in your list; it does not keep the panel open. To pin the space you are in, one you found through **All spaces** included, select the pin right of its title on its page; on a phone that is the only place to pin it, since the switcher's rows have no pin there. Your pins follow you to every device; Your space is always pinned.

The path above a project's page starts with its space, as in **Finance / Finance operations / Tasks**, and a space's own pages start with the space, as in **Finance / Projects**: inside a place there is no **Home** before it. Select the space to open it. All spaces, and Personal's own page in Your space, still start at **Home**. In **Find a project**, the first row is the project's space.

## All spaces

**All spaces** (`/spaces`) lists every team space in the organisation as a card: its name, its description, its admins, and what you have there: **A member**, **An admin**, or the number of projects you are in. Your space is shown too, as **Yours**. Organisation admins also see **New space**, and **No admin.** on the card of a space whose last admin has left: see [Make and run a team space](manage-a-space.md).

Every team space is listed to everyone. A space's name is a label, like a department's, so put anything secret in a project that only its people see, whose name stays hidden.

## What you see in a space

What a space shows you depends on how you are in it. The same rule builds every list that names spaces, so the answer is the same wherever you look.

| You are | Menu | You see |
|---|---|---|
| **A member** of the space (Sam, Priya or anyone Finance's admins added) | **Overview**, **Projects**, **People**, **Settings** | Its description and admins; its projects whose tasks are open to the space or to the organisation, and others you are in; its people |
| **In one of its projects, but not a member** (Dana, added to one Finance project) | **Overview**, **Projects** | Its description and admins; only your own projects there and projects open to the organisation. A line says how you are in: "You're in Finance through Launch costing." Never its people, nor projects open only to the space |
| **Neither** (Jo, who joined today) | **Overview** only, as a landing page | Its name, its description, its admins ("Ask Sam or Priya to join") and its projects that are open to the organisation. Never its people, its other projects, or a count of them |
| **An organisation admin** who is not a member (Robin) | **Overview**, **Projects**, **Settings** | The same as a member sees of its description and admins, and every project in it as facts only: see [Take over a project](close-move-and-take-over.md#take-over-a-project) |

A project that only its people see is never named or counted to anyone else, in any list, card or search. The one exception is an organisation admin, who sees that it exists, with its name, key, space, admins, number of members and last activity, but none of its work.

## The pages of a space

- **Overview** (`/spaces/<key>`): for a member, the description, the admins, a short list of its projects with their dates and who sees their tasks, its people in one line ("Admins: Sam, Priya. 6 people"), and a reminder of what being in the space gives. Space admins see **New project** here.
- **Projects** (`/spaces/<key>/projects`): the projects you can see in this space as cards, each with its name, its description, and one line of facts: its dates (or **Ongoing**, or **Closed** and the day once it is closed), who sees its tasks, and your role where you have one. Closed projects are folded under **Closed**. Select a card to open the project. Organisation admins also see **Move…** on each card, and the projects they are not in, as facts, under **Projects you are not in**, closed ones folded there too. A space with none says **No projects here yet.** to its admins, and "Nothing here you can see yet. Ask Sam or Priya." to everyone else.
- **People** (`/spaces/<key>/people`): the space's members, admins first. It says at the top what being in the space gives. It never lists the people of a project. See [Make and run a team space](manage-a-space.md#add-and-remove-people).
- **Settings** (`/spaces/<key>/settings`): see [Make and run a team space](manage-a-space.md#change-a-spaces-settings). Members read it; admins change it.

When a space's last admin has left the organisation, its card, Overview and Settings tell only organisation admins: they read **No admin.** where its admins would be named, with **Appoint one in Settings**. On those pages, and on an empty Projects, everyone else sees no admins named, and where the page would say whom to ask, it says "Ask an organisation admin."

If an address names a space that doesn't exist, or someone else's Your space, the page says there is no such space here, with **Go to all spaces**.

## Your space

Your space opens at `/space`. Its menu has **Overview**, **Projects** and **Settings**, and no **People**, since only you are in it. **Overview** and **Settings** are the Overview and Settings of **Personal**, drawn as a project's place: see [Your space](../getting-started/first-conversation.md#your-space). **Projects** (`/space/projects`) lists Personal and your other personal projects. Your space is not on the list of any other person, and nothing in it is named to anyone else.

**Your tasks**, the list of tasks assigned to you across projects, is unchanged. The project that used to be called **My tasks** is now **Personal**.

## Projects open to a space

A project's admins can let everyone in its space see its tasks. Each member of the space is then a Viewer of it: they see its tasks and can comment. Its conversations, files and runs stay with its Members and Admins, and nobody joins by themselves: ask one of its admins to add you. See [Who can see a project's tasks](projects.md#who-can-see-a-projects-tasks).

## All projects by space

**Projects** in the rail (`/projects`) groups the projects you can see by space: Your space first, then the spaces you work in, then spaces where you weren't added to any project, each in alphabetical order. A heading links to its space. Your space's group holds **Personal** and your other personal projects, marked **Only you**; Personal has no pin of its own. In each group your own projects come first, then **Others you can see**, then **Closed**, folded. Pinned projects stay at the top. Someone whose only project is Personal sees it here.
