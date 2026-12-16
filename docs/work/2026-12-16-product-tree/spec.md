---
name: The product tree — spec
description: Products that nest, a project that names the products it works on, and a task that names one of them, ported from a design approved earlier and fitted to planning across projects as it is now — the roadmap, the Overview, parents in any project and the Planner role.
created: 2026-12-16
---

# The product tree — spec

**Status:** Draft, for the owner's approval.

## Purpose and outcome

An organisation builds products, and its plans are about them. Fernhill's Shop project works on the web store, checkout
and the mobile app; its Spring launch project works on the store alone. Today hq can't say that: a product has no parent,
a project belongs to at most one product, and a task names none. So a plan can be read by project and by milestone, but
not by what it builds.

This design was approved on 6 December 2026 as part of a larger unit that was later frozen before it landed. Its
products part is taken over here unchanged, apart from what planning across projects (built since) asks of it.

Done when:

- A product may have a parent; a product with no parent and everything under it is a **product tree**.
- A project names the products it works on, from any trees, in order; each task, an epic or initiative included, names
  any of them.
- A product's page says who works on it and what is planned for it, as far as the viewer may see.
- The roadmap can be filtered and grouped by product.
- A person's connection reads and changes all of it through MCP and the command-line client.

## Products

These rules are the approved design's, except where a note says otherwise.

1. **A product may have a parent product**, from the same organisation. A parent chain that would reach itself is
   refused: "Gift cards can't sit under Storefront: Storefront is already under Gift cards."
2. **A product tree** is a product with no parent and everything under it. Fernhill has two: **Shop** (children
   **Storefront**, **Checkout**, **Mobile app**) and **Gift cards**.
3. **Changing a product's parent changes no task**, only where its tasks roll up. Its settings say so.
4. **Deleting a product in use** — named by a project or a task, or with child products — says so, with the counts,
   and offers three ways: **Retire** (`sunset`: it stays, its history with it, and no longer offered for new work),
   **Force delete**, or Cancel. *Force delete* removes it from every project and task that names it, and moves its
   child products up to its own parent; the confirmation says how many projects, tasks and child products that is.
   A product nothing uses is deleted at once. *(Changed: the approved design refused it.)*
5. **Products are the organisation's, changed by its admins**, as today. Programmes are unchanged.
6. **A project names the products it works on**, chosen by its admins from the organisation's products, from as many
   trees as it likes, in an order they set.
7. **A task names any products** its project names, or ones under them: none, one or several. When the project names
   exactly one product, a new task starts with it. *(Changed: the approved design allowed one, so a task touching two
   named their common parent.)*
8. **Removing a product from a project's list** is refused while a task of the project names it or one under it, with
   how many.
9. **Who works on a product**: every project that names it or a product under it, each shown only to a viewer who may
   see that project. A private project the viewer isn't in is neither named nor counted.
10. **Roll-up.** A read by product counts a task under each product it names and every product above them.
11. **Totals count each task once.** A product's own count is the tasks that name it or a product under it. Any total
    over several products, or of a parent over its children, counts distinct tasks: a task naming both Checkout and
    Storefront counts once in Shop, and once in a total of Checkout and Storefront. No read adds product counts together.

## Fitting planning across projects

Planning across projects was built after the design above, and changes three things it assumed:

- **A parent may be in another project.** The design assumed epics stayed in their project.
- **There is a roadmap screen** (grouped by project or date, with filters, Flow and Timeline) and a project's
  **Overview**. The design assumed the roadmap would be a page an agent writes.
- **A Planner sees a project's tasks and not its work.** The design knew only members.

So these are added (each a question for the owner below):

- **A task's product is its own,** never taken from its parent. A task in Customer research under a Website relaunch
  epic names a product of Customer research's, or none. A roll-up by product counts what names that product, wherever
  its parent is.
- **The roadmap** gains a **Product** filter in its View panel (any of the chosen products or one under them), and
  **Group by product**: a card sits under the product its topmost epic or initiative names, and *No product* holds the
  rest. A card shows its product.
- **A product's page** lists its plan as the roadmap does: the cards (topmost epics and initiatives) that name it or a
  product under it, by milestone, each counted from what the viewer sees, as the roadmap's cards are.
- **What a viewer sees is the planning rules' own.** A Planner of a project sees its tasks on a product's page as on the
  roadmap; anyone sees only what their role in each project gives them.
- **A project's Overview is unchanged.** A product's page is the overview of a product.

## Screens

- **Organisation › Products.** The product tree in place of today's flat list, at the page's left, boxed; choosing a
  product changes only the page beside it. Routes stay `/products` and `/products/<slug>`.
- **A product's page.** Its name, description, parent and counts the viewer may see ("4 child products · 2 projects").
  *Projects working on it*, each with its space. *Plan*: its cards by milestone, as above. *Child products*: each, with
  its cards counted. Empty: "No project works on Gift cards yet. A project's admins add it in the project's Settings."
- **A product's settings** (organisation admins): name, parent (a picker without itself and what is under it),
  description, status.
- **A project's Settings › General › Products** (the project's admins): the products it works on, in order; removing
  one that tasks name says how many.
- **A task's products**: a picker of the products the project names, each with its tree beneath it, several allowed,
  on the task's page and in New task. Empty, for the project's admins: Add products.
- **The roadmap's View panel**: the Product filter and Group by product.

Every state of these screens (loading, empty, failed, refused) follows the repository's rules for failures.

## Data and operations

| Record | Change |
|---|---|
| `Product` | `parentId`, optional, restricted on delete |
| `ProjectProduct` | New: a project, a product, its position; unique on the pair |
| `TaskProduct` | New: a task and a product; unique on the pair; cascades with the task; removed with the product when it is force-deleted |
| `Project.productId` | Kept, marked deprecated; the migration copies each into one `ProjectProduct` row, and hq no longer reads it |

The migration keeps every row: each project's product becomes its one named product, and no task gets a product.

| Operation (MCP and the client) | Who |
|---|---|
| `update_product` and `create_product` take `parentId`; `list_products` and `get_product` return the tree | Organisation admins change; anyone reads |
| `set_project_products` | The project's admins |
| `create_task` and `update_task` take `productIds` (all of the task's products); task reads return them; `list_tasks` takes a `productId` filter (under it included) | Whoever may change or read the task |
| `delete_product` takes `force: true` to delete a product in use; without it, a product in use is refused with the counts | Organisation admins |
| `get_roadmap` takes a product filter and grouping | Whoever reads the roadmap |

These are additions: the client protocol and the tools move as versioning says, nothing removed.

## Security

1. **A product names only projects the viewer may see**, on its page, in a roll-up and through `get_product`.
   *Tested by* a product named by a private project, read by a non-member on screen and through a connection.
2. **A run reads a product's projects within its boundary**: a run confined to its project sees only that project under
   the product. *Tested by* a run in one project reading a product another names.
3. **A task names only a product its project works on**, or one under it, at every door (screens, MCP, the client, a
   change of type). *Tested by* each door.
4. **A product's plan counts only what the viewer sees**, as the roadmap does. *Tested by* a Planner and a non-member
   reading a product's page.

## Questions for the owner

1. **A task's products are its own, never inherited from its parent across projects.** *Recommended:* yes. Inheriting would
   let a parent in one project decide something about a task in another, which planning across projects avoids.
2. **The roadmap gets a Product filter and Group by product.** *Recommended:* yes, both. They are what makes the tree
   useful for a plan like the maintainers', where one project works on several products.
3. **A product's page shows its plan by milestone**, as the roadmap does, not a list of epics by state as first
   designed. *Recommended:* yes, so the two read the same and share one read.
4. **The decision record.** The earlier unit amended adr-0061 (a product and a programme group work and own nothing) in
   place to say products nest and belong to projects and tasks. Records are no longer amended. *Recommended:* a short
   new record that supersedes adr-0061 and says the same, so that products still own nothing.

## Not in this unit

- Programmes, and removing them.
- Custom fields, epics that wait on outside gates, and the organisation view: other parts of the earlier design.
- Service Requests.
