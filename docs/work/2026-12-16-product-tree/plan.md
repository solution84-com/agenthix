---
created: 2026-12-16
description: How the product tree is built from its spec, in three phases — the records and their rules, the screens and the roadmap, and the documents — porting what an earlier unit built and changing it where the spec does.
---

# Implementation plan · The product tree

**Status:** Draft, 16 December 2026, from the approved [spec](spec.md).

## Goal

Products that nest, a project that names the products it works on, a task that names any of them, and a plan read by
product, as the spec describes, before the maintainers' plan is moved into hq.

**In scope:** everything in the spec; a decision record that supersedes adr-0061; the concepts, guide and QA stories it
changes.

**Out of scope**, for the reasons in the spec's *Not in this unit*: programmes, custom fields, outside gates, the
organisation view, Service Requests.

## Decision records

- **Depends on:** adr-0233 (a task has one parent in any project, and nothing opens through it), adr-0090 (a connection
  to hq is a person's own). Both Accepted.
- **Implements:** a new record, written in phase 3, that supersedes adr-0061: products nest and belong to projects and
  tasks, and still own nothing.
- **Revisits:** adr-0061, superseded by that record.

## Approach

**Port, then change.** An earlier unit built most of this (its first phase), on a branch that was frozen and never
lands. Its product parts are the starting point: the product tree and its rules, a project's products, the screens and
their tests. They are taken over where the spec keeps them and changed where it doesn't: a task names several products
(a link table, not one column), a product in use can be force-deleted, and totals count each task once. Nothing of that
unit's other parts comes over.

**One read for a product's plan.** A product's page and the roadmap's product filter and grouping read through the
roadmap's existing read, given a product, so the two always agree and what a viewer sees is the planning rules' own.

**The migration keeps every row:** each project's one product becomes its first named product; no task gets a product.
`Project.productId` stays, marked deprecated, and hq stops reading it.

**Lanes.** One lane builds phases 1 and 2 in this unit's worktree, in order. It runs its files' tests, the integration
tests of what it touches and the typecheck of each module; CI runs the rest when the branch is pushed. The lead writes
phase 3's decision record with the owner, and reviews the screens before the owner sees them.

**Branches and landing.** This branch, `feature/product-tree`, stands on `fix/0.2-fixes` and is rebased onto it as
fixes land; the command-line client's branch is rebased onto this one. It is regrouped into a few commits by part,
and lands after the fix branch and before the client. Pushes go to the private mirror until its pull request.

## Work breakdown

### Phase 1 — Records, rules and tools

**Delivers:** the product tree in hq's data and through MCP and the client. **Starts when:** the spec is approved
(done). **Execution plan:** none — a lane, from the earlier build.

- [x] 1.1 A product's parent, with the loop refused; the migration and the project's products copied from `productId`
- [x] 1.2 A project's products, in order (`ProjectProduct`); removing one that tasks name refused with the count
- [x] 1.3 A task's products (`TaskProduct`), only from its project's products or under them, at every door
- [x] 1.4 Deleting a product: Retire, refused in use with counts, `force` removes it everywhere and lifts its children
- [x] 1.5 Reads by product: roll-up under a product, totals counting each task once, projects shown only to who may see them
- [x] 1.6 Tools: `parentId` on products, `set_project_products`, `productIds` on tasks, a `productId` filter on `list_tasks`, `force` on `delete_product`

### Phase 2 — Screens and the roadmap

**Delivers:** the tree on every screen the spec names, and the roadmap by product. **Starts when:** phase 1 is built.
**Execution plan:** none — the same lane.

- [x] 2.1 Organisation › Products: the tree beside the page
- [x] 2.2 A product's page: who works on it, its plan by milestone, its child products; a product's settings
- [x] 2.3 A project's Settings › Products
- [x] 2.4 A task's products: the picker on the task's page and in New task
- [x] 2.5 The roadmap: a Product filter and Group by product; a card shows its products
- [x] 2.6 Deleting a product on screen: Retire, Force delete, Cancel, with the counts

### Phase 3 — Documents

**Delivers:** the record and the reference documents for what was built. **Starts when:** phase 2 is built.
**Execution plan:** none — the lead and the lane.

- [x] 3.1 The decision record superseding adr-0061, with the owner's approval
- [x] 3.2 Concepts (products, planning), the user guide's pages, and the QA stories and scenarios

## Deviations

| When | What changed | Why |
|---|---|---|
| 16 Dec | Built on the command-line client's branch, as its phase 2b, instead of on a branch of its own | The client's rehearsal needed the tree; the owner's rule puts a feature a unit depends on in that unit |
| 16 Dec | Where the code differs from this spec, the concepts, the user guide and the QA contract describe the code. Among them: a product can be taken off a project while another product left on its list still covers its tasks' products; Group by product shows a card only under the products it names, not under their parents; a retired product can still be named through the tools | Found when the documents were written against the code at the close; none changes what the spec set out to do |

## Closing note (16 Dec 2026)

Closed with the command-line client unit, whose closing note covers both: accepted by the owner with that unit's
rehearsal. Decision record: adr-0237 written, superseding adr-0061.
