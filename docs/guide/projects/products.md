---
title: Products
description: Arrange what your organisation builds as product trees, say which products a project works on and which a task is for, and read the plan by product.
sidebar:
  order: 4
---

A **product** is something your organisation builds or runs, such as a web store, a checkout or a mobile app. Products
can sit under other products: Fernhill's **Shop** has **Storefront**, **Checkout** and **Mobile app** under it. A product
with nothing above it, and everything under it, is a **product tree**. Fernhill has two, **Shop** and **Gift cards**.

A project says which products it works on, and each of its tasks can say which of those it is for. Then a product's page,
and the roadmap, show the plan by what it builds. Products are pages in **HQ**, your organisation's home in Agenthix.
They give nobody access to anything: what you see of each project's work is what your role in that project gives you.

## The Products page

Open your organisation's page from your menu, with **Organisation**, and select the **Products** card (`/products`).

The product trees are at the left, each product with what is under it indented beneath it. A retired product is marked
**Retired**. Select a product to open its page beside the trees; on a phone the page replaces the trees, and **‹ Products**
goes back.

Organisation administrators see **New** above the trees, to make a product.

## A product's page

At the top are the product's description and one line of counts, such as **Under Shop · 2 child products · 1 project · 4
tasks**. Every count is only of what you can see. Below it:

- **Projects working on it**: each project you can see that works on the product, or on a product under it, with its key
  and its space. A private project you aren't in is neither listed nor counted. With none, the page says so: "No project
  works on Gift cards yet. A project's admins add it in the project's Settings."
- **Plan**: the epics and initiatives that are for the product, or for a product under it, by milestone, the next one
  first, then those with **No milestone**. These are the same cards as on the [roadmap](plan-across-projects.md#the-roadmap),
  counted the same way.
- **Child products**: each product directly under it, with how many epics and initiatives and how many tasks are for it.

**Counts never add up twice.** A task for both Checkout and Storefront counts once in each of them, and once in Shop, so
the counts of a product's children can add up to more than its own.

## Make and change a product

Organisation administrators only.

1. On the Products page, select **New**, or open a product and choose **Settings** from its **⋯** menu.
2. Give its **Name** and **Description**.
3. Choose its **Parent product**, or **None: it is a product tree of its own**. A product can't be put under itself or
   under anything already under it.
4. Choose its **Status**: **Active**, or **Retired** for a product no longer worked on.
5. Select **Create** or **Save**.

Moving a product to another parent changes no task: its tasks keep naming it, and now count under its new parent.

## Retire or delete a product

Organisation administrators only. Open the product, then choose **Delete the product** from its **⋯** menu.

- **Nothing uses it**: confirm with **Delete**, and it is deleted for good.
- **It is in use**, because a project works on it, a task is for it, or it has products under it: the dialog says what
  uses it, with the counts, such as "1 project works on it, 3 tasks name it". Of work you can't see, it says only that
  something uses it. Choose one of:
  - **Retire** keeps the product and everything that names it, and stops offering it for new work: it can no longer be
    added to a project or a task.
  - **Force delete** deletes it for good. It is taken off every project and task that names it, and the products under it
    move up to its own parent.
  - **Cancel** changes nothing.

A retired product can be made **Active** again in its settings.

## Choose the products a project works on

A project's administrators choose them. Open the project's **Settings** and find **Products**.

- **Add a product…** lists every product of the organisation, from all its trees, except retired ones. Choose one and
  select **Add**.
- The list is in the project's order: the up arrow moves a product earlier. Each says how many products are under it.
- **✕** takes a product off. While some of the project's tasks are for it, or for a product under it, that is refused,
  and the dialog says how many tasks: take it off those tasks first.

Everyone else in the project reads the list as text. A personal project works on no products.

## Say which products a task is for

A task can be for none, one or several of the products its project works on, or the products under them. Anyone who
plans in the project — a **Planner**, a **Member** or an **Admin** — chooses them under **Products** in the task's details:

- **Add a product…** offers the project's products, each with the products under it indented beneath. Retired products
  aren't offered.
- **✕** on a product takes it off the task.

The same **Products** is on the **New task** page. When the project works on exactly one product, a new task starts with
it; when it works on none, the page says so and asks nothing.

A task's products are its own. A subtask doesn't take its parent's products, even when the parent is in the same project.
When the project works on no products yet, the task says so, and the project's administrators see **Add products**, which
opens the project's Settings.

## Read the roadmap by product

In the roadmap's **View** panel (see [Choose how you look at it](plan-across-projects.md#choose-how-you-look-at-it)):

- **Product** keeps the epics and initiatives for the products you tick, or for products under them. Tick **Shop** to see
  everything for Storefront, Checkout and Mobile app too. It lists the products that the cards on the roadmap are for, and
  isn't there when none is.
- **Group by** **Product**, on **All projects**, puts each card under each product it is for, and the rest under **No
  product**. A card for two products is in both groups.

Each card says its products after its status. A milestone's count is the same whatever you group or filter by.
