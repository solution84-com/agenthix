# Product

```mermaid
flowchart LR
    subgraph T["1 · The product tree Shop"]
        SHOP["Shop"]
        SF["Storefront"]
        CO["Checkout"]
        MA["Mobile app"]
    end
    GC["2 · Gift cards<br>a tree of its own"]
    P1["3 · Project: Shop<br>works on Shop, Gift cards"]
    P2["4 · Project: Spring launch<br>works on Storefront"]
    E["5 · SHOP-8 One-page checkout<br>names Checkout, Storefront"]
    SF -->|"parent"| SHOP
    CO -->|"parent"| SHOP
    MA -->|"parent"| SHOP
    P1 -.->|"works on"| SHOP
    P1 -.->|"works on"| GC
    P2 -.->|"works on"| SF
    E -->|"in"| P1
    E -.->|"names"| CO
    E -.->|"names"| SF
```

**Key.** 1: a product may sit under another; a product with no parent and everything under it is a **product tree**. 2: a
product with no parent and nothing under it is a tree too. 3 and 4: a project names the products it works on, from any
trees, in its own order. 5: a task names any of its project's products, or products under them. It counts once in
Checkout, once in Storefront and once, not twice, in Shop.

A **product** is a persistent, named thing an organisation builds — a web store, a mobile app, a service. Projects are
the units of work that build or maintain it. Fernhill has two product trees: **Shop**, with **Storefront**, **Checkout**
and **Mobile app** under it, and **Gift cards**.

A product exists whether or not any project works on it at the moment. Not every project works on a product, and not
every task names one: a project called "Manage my personal life" has none, and that is fine.

---

## What a product does

A product lets a plan be read by what it builds: which projects work on it, and which epics and initiatives are planned
for it, by milestone, across projects. It owns nothing. It holds no files, workspaces, members, knowledge or runs, a run is
never bound to one, and **no access check consults a product**
([ADR-0237](../../adr/adr-0237-products-nest-and-belong-to-projects-and-tasks-and-still-own-nothing.md), which supersedes
[ADR-0061](../../adr/adr-0061-a-product-and-a-programme-group-work-and-own-nothing.md)). Storage belongs to a project or
a person ([workspace.md](../workspace/workspace.md)).

## Products nest

A product may have a **parent** product. A parent chain that would reach the product itself is refused, in words: "Gift
cards can't sit under Storefront: Storefront is already under Gift cards." Changing a product's parent changes no task, only
where its tasks roll up; the product's settings say so.

## A project names the products it works on

A project's admins choose the products it works on, from as many trees as they like, in the order they set (Settings ›
**Products**). Its tasks may name those products and any product under them. A personal project names none: products are
the organisation's.

Taking a product off the list is refused while a task of the project names it, or a product under it that nothing left on
the list covers, saying how many tasks: "Storefront can't be removed: 3 tasks name it or a product under it."

## A task names its products

A task names **none, one or several** of the products its project works on, or products under them. When the project
works on exactly one product, a new task starts with it. A product the project does not work on, nor under one it works
on, is refused at every door: the task's page, New task, and every tool that makes or changes a task.

**A task's products are its own.** Nothing is taken from its parent, which may be in another project
([ADR-0233](../../adr/adr-0233-a-task-has-one-parent-in-any-project-and-nothing-opens-through-it.md)). A task in Customer
research under a Website relaunch epic names a product of Customer research's, or none.

## Reading by product: roll-up and totals

- **Roll-up.** A task counts under each product it names and every product above them. A task naming Checkout counts in
  Checkout and in Shop.
- **Totals count each task once.** A product's own count is the tasks that name it or a product under it. A total over
  several products, or of a parent over its children, counts distinct tasks: a task naming both Checkout and Storefront
  counts once in Shop. No read adds one product's count to another's, so the counts of a parent's children may add up to
  more than the parent's.
- **A product's plan is the roadmap's.** Its page lists the cards — the topmost epics and initiatives on a milestone —
  that name it or a product under it, by milestone, read by the roadmap's own read given the product
  ([planning.md](../tasks/planning.md#the-roadmap)). The two always agree.

## Retire, Force delete or Cancel

A product's **status** is `active` or `sunset`, shown on screen as **Retired**. A retired product keeps its history and
everything that names it; the screens no longer offer it to add to a project or a task.

Deleting a product nothing uses deletes it after a plain confirm. Deleting one **in use** — a project works on it, a task
names it, or it has child products — says what uses it, with the counts, and offers three ways:

| Choice | What it does |
|---|---|
| **Retire** | Sets it to Retired, and deletes nothing. Not offered for a product already retired |
| **Force delete** | Takes it off every project and task that names it, moves its child products up to its own parent, and deletes it, all at once |
| **Cancel** | Changes nothing |

Through a tool, `delete_product` refuses a product in use with the same counts unless it is given `force: true`.

## Who sees and changes what

| Who | Sees | Changes |
|---|---|---|
| Everyone in the organisation | Every product, its place in the tree, its name, description and status | — |
| A person reading a product's page | Only the projects they may see that work on it or a product under it: a private project they aren't in is neither named nor counted. Of each project's tasks and cards, what their role there gives them, as on the roadmap | — |
| Organisation admins | Before a delete, what uses the product as they may see it, and only that work they can't see uses it besides | Create products, change their name, description, parent and status, retire and delete them |
| A project's admins | — | The products the project works on, and their order |
| Whoever may plan a task (Planner, Member, Admin) | — | The task's products |

A run reads a product through its own boundary: a run confined to one project sees only that project under the product.
A person's connection sees what its person sees, narrowed to its own project list.

---

## Relationship to projects and tasks

```mermaid
erDiagram
    Product ||--o{ Product : "parent of"
    Product ||--o{ ProjectProduct : "worked on by"
    Project ||--o{ ProjectProduct : "works on, in order"
    Product ||--o{ TaskProduct : "named by"
    Task ||--o{ TaskProduct : "names"
    Project ||--o{ Task : "has"
```

- A project works on any number of products, in order (`ProjectProduct`, with its position).
- A task names any number of its project's products, or of products under them (`TaskProduct`). Its rows go with the task.
- `Project.productId` is deprecated: hq writes it as the first product the project works on, and reads nothing from it.

---

## Fields

| Field | Type | Purpose |
|---|---|---|
| `name` | string | Display name, e.g. "Checkout" |
| `slug` | string (unique) | URL-safe, lowercase, hyphenated identifier, e.g. `checkout`; its page is `/products/<slug>` |
| `description` | string? | What this product is |
| `vision` | string? | Where it is headed long-term — context for agents scoping decisions |
| `status` | `ProductStatus` | `active` (the default) or `sunset`, shown as **Retired** |
| `parentId` | string? | The product it sits under; none for the top of a tree |

---

## What it is not

- **Not a container that owns projects or tasks** — projects and tasks name a product; force-deleting it takes it off
  them and deletes neither.
- **Not a time-bounded construct** — a product has no start or end date.
- **Not a way in** — naming a product, or working on one, grants nobody anything.
- **Not required** — many valid projects and tasks name none.

---

## Where in the code

| What | Where |
|---|---|
| Schema | `hq/schema.prisma`: `Product.parentId`, `ProjectProduct`, `TaskProduct` |
| The trees, roll-up and the parent check | `hq/src/products/productTree.ts` |
| A project's and a task's products | `hq/src/products/projectProducts.ts`, `taskProducts.ts`, `projectProductOperations.ts` |
| A product's page and who sees what | `hq/src/products/productReads.ts`, `productViewer.ts` |
| Deleting, retiring | `hq/src/products/productDelete.ts` |
| The roadmap by product | `hq/src/projects/planning/roadmapFilter.ts`, `roadmapByProduct.ts` |
| Tools | `hq/src/server/controlplane/productOps.ts`, `taskListOp.ts`, `roadmapOp.ts` |
| Screens | `hq/src/products/components/`, `hq/src/projects/pages/settings/ProductsSection.tsx` |

---

## Related

- [project.md](./project.md) — the unit of work that works on products
- [program.md](./program.md) — a goal several projects work towards
- [planning.md](../tasks/planning.md) — the roadmap, its Product filter and Group by product
