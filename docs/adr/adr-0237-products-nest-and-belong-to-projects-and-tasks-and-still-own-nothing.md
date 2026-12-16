---
created: 2026-12-16
description: A product may have a parent product; a project names the products it works on; a task names any of its project's products. Products, like programmes, still own no storage, members or runs, and a product is never consulted by an access check. Supersedes adr-0061.
---

# ADR-0237: Products Nest and Belong to Projects and Tasks, and Still Own Nothing

**Date:** 2026-12-16
**Status:** Accepted

## Context

adr-0061 made a product and a programme groupings: a project could be filed under one of each, for reports, and neither
owned storage, members or runs. A product could not have a parent, a project belonged to at most one product, and a task
named none.

That is too little for an organisation whose plan is about what it builds. One project often works on several products
(a line kept in one project, with a web store, checkout and a mobile app), a product has parts (checkout is part of the
shop), and a piece of work often touches more than one product. Reading the plan by product, with a parent's figures
including its parts', needs all three.

## Options considered

- **Labels on tasks** (`product:shop/checkout`). Rejected: anyone may type any label, so a misspelling silently drops
  work out of a product's view; nobody owns the list; renaming a product rewrites every task. A product is an
  organisation-wide thing with its own name and life, not a word on a task.
- **A product as a task** (a task of type Product at the top of the plan's tree, as a programme became a parent task).
  Rejected: a task has one parent, so work could serve only one product, and a product would carry a task's status and
  progress, which never fit it.
- **A managed set of labels for products.** Rejected: a second kind of label, kept only for products, to work around
  not having the record.
- **One product per task, as first designed.** Rejected: real work touches several products, and naming a common
  parent instead loses which.
- **Products nest, and belong to projects and tasks (chosen).**

## Decision

**A product may have a parent product.** A product with no parent and everything under it is a product tree.

**A project names the products it works on**, from any trees, in order. **A task names any of its project's products**,
or ones under them: none, one or several. A task's products are its own; nothing is inherited through its parent in
another project.

**Reading by product counts each task once.** A product's figures are the tasks that name it or a product under it; any
total over several products, or of a parent over its children, counts distinct tasks, and no read adds products' figures
together.

**A product, like a programme, still owns nothing.** It holds no storage, no members and no runs, a run is never bound to
one, and **no access check consults a product.** What a person sees of a product's projects and tasks is exactly what
their role in each project gives them, so a product never names or counts a project the person can't see.

**A product in use is not deleted by accident.** Deleting one that a project or a task names, or that has children,
offers Retire, which keeps it and its history, or a forced delete, which removes it from every project and task and
moves its children up to its parent.

Programmes are unchanged from adr-0061: they group projects and own nothing.

## What this binds

- Storage, placement, membership and access checks still handle two owner kinds, a person and a project.
- Every read by product follows the viewer's role in each project, and counts each task once.
- A project's products are chosen by the project's admins; the organisation's products themselves by its admins.
- A project's single `productId` is deprecated: a project's products are its named list.
- Undoing it means a project returns to one product and a task to none, and the plan can no longer be read by what it
  builds.

## Consequences

### Positive

- The plan can be filtered and grouped by product, with a parent including its parts, across projects.
- A product is one named thing everyone points at: renamed once, never misspelt on a task.

### Negative

- A task's products must be kept right by whoever plans it; nothing infers them.
- A product's figures and a project's never add up, by design: the same task may count under several products.

### Risks

- A read that forgot to count distinct tasks would overstate a parent product's work. The rule is tested on each read
  by product; a new read must keep it.

## References

Supersedes adr-0061. adr-0233 (a task has one parent in any project, and nothing opens through it).
