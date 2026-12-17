---
title: Make and run a team space
description: Make a team space, appoint its admins, add its people, change its settings and create projects in it.
sidebar:
  order: 3
---

A **team space** groups an organisation's projects, such as a department's or a product line's. See [Spaces and Your space](spaces.md) for what spaces are and what each person sees. **HQ** is your organisation's home in Agenthix.

## Make a team space

Only organisation admins make team spaces.

1. Select **Spaces**, then **New space**.
2. Give it a **Name**. A **Key** follows the name, in lowercase letters, digits and single hyphens, starting with a letter, such as `finance`; type your own and it stays. The key is the space's address, `/spaces/finance`. `general` and keys starting `person-` are kept for the spaces HQ makes itself.
3. Add a **Description** if you like.
4. Under **Admins**, you are already chosen. Keep yourself, add others such as Sam and Priya for Finance, or remove yourself and choose who manages it instead. A space with no admin cannot be made.
5. Select **Create space**. The new space opens on its **Overview**, with no projects yet.

Being an organisation admin does not make you an admin or member of a space: you are its admin only if you keep yourself among its admins, and otherwise you are appointed like anyone else. A space's admins add its people and create its projects.

## Add and remove people

Open **People**. Only the space's admins change it.

- **Add someone** adds anyone in the organisation as a member. The dialog stays open, saying who was added, until you press **Done**.
- **Make admin** and **Make member** change a person's role.
- **Remove** takes a person out of the space, after a confirm. On your own row it reads **Leave**: you stay in every project you are in, and stop seeing the space's projects whose tasks are open only to the space, and its People and Settings.

A space always keeps at least one admin. Removing or demoting the last one is refused, and the page says "Finance needs at least one admin. Make someone else an admin first. Nothing was changed." If the last admin leaves the organisation, organisation admins see **No admin.** on the space's card, its Overview and its Settings, and appoint one in **Settings**. Those pages name no admins to anyone else, and where they would give an admin's name, they say "Ask an organisation admin."

Being a member or an admin of a space gives no project's work. A person added to one Finance project need not be a Finance member, and a Finance admin is not in a Finance project unless its admins add them.

## Change a space's settings

Open **Settings**.

- **Name**, **Description** and **Default site** are changed by the space's admins, and read by its members. The default site is where a new project in the space runs, unless its creator picks another. Choosing nothing uses HQ's default site.
- **Key** is changed by organisation admins. When it changes, old links to the space stop working.
- **Appoint an admin** is shown to organisation admins when the space has none.

## Create a project in a space

Only a space's admins create projects in it. Members of an organisation can no longer make a project outside a space they administer. They can still make a [personal project](projects.md#personal-projects).

From a space's **Overview** or **Projects**, select **New project**: see [Create a project](projects.md#create-a-project). The creator becomes the project's first admin and the only person in it.

**New project** shows on a space's pages only to its admins. From **Projects**, someone who administers no team space is offered only **Your space**, with a line saying that a team space's projects are made by its admins. If you stop being a space's admin while the dialog is open, it keeps what you typed and says why the project can't be made there: see [Create a project](projects.md#create-a-project).

## Name the project for what it does

A space's ongoing project should be named for what it does, such as "Finance operations" or "Shop product", never for the space itself. The dialog hints at this.
