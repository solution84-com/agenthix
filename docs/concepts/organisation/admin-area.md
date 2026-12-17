# The organisation's admin area

**Manage organisation** is the part of HQ at `/admin`, for organisation admins only, drawn inside the same shell as every other screen: both rails, the conversations panel and the Notifications and Runs panels are there as anywhere. Everything an admin
changes about the organisation lives there; the [Organisation page](organisation.md) is what every member sees and is
only a way in.

```mermaid
flowchart LR
    M["1 · A member<br/>sees the Organisation page"] 
    A["2 · An organisation admin<br/>Manage, on the right rail<br/>or on the Organisation page"] --> G{{"3 · The guard<br/>nothing under /admin loads<br/>until the person is known to be an admin"}}
    G --> O["4 · Overview"]
    G --> P["5 · People"]
    G --> AG["6 · Agents"]
    G --> MB["7 · Models and billing"]
    G --> S["8 · Settings"]
    G --> W["9 · Where work runs"]
```

## Getting in, and who is kept out

An organisation admin reaches it from **Manage**, on the right rail just below their initials, or from **Manage** on the
Organisation page. In the area, the menu is drawn in the panel slot beside the left rail, headed *Manage organisation*: it
is always docked on its pages, so it has no keep-open, and it has no way back of its own. Pressing **Manage** again,
while it is lit, takes the person back to the page they came from (Home when they opened it straight; the address is
kept for the browser tab), and so does a place on the left rail or the browser's Back. On a phone the same sections are
listed in the one drawer, after the places.

Anyone else who opens an address under `/admin` is told it is for admins and shown nothing: the screen draws no admin page
and loads no admin data until the person is known to be an admin. This is the first guard and not the only one, because the
server refuses every admin operation again, whatever the screen showed. The fleet admin role is separate and gives no part
of this area: a fleet admin looks after machines and sites in the Fleet Console ([the fleet](../fleet/fleet.md)).

## What is in it

| Group | Pages | For |
|---|---|---|
| **Overview** | Overview | What needs an admin first, the organisation's figures (people, agents, projects) and today's numbers |
| **People** | People and invitations, Teams | Inviting, roles, removing and erasing people; teams |
| **Agents** | Agents | Each agent's instructions, skills, settings and permissions, its own models and voice and its list, the projects it is in, usage, export, stop and delete |
| **Models and billing** | AI (its [providers](../providers/providers.md) and [models](../models/models.md)), [Billing profiles](../billing/billing.md#billing-profiles), [Usage](../billing/billing.md#the-usage-report) | Who the organisation reaches AI through, what everyone uses by default and which models may run, whose cost is whose, and what it cost |
| **Settings** | General (with the sign-in page choice), GitHub, Automation, Runs, Memory, Tool risk rules, and Web search | How the organisation works |
| **Where work runs** | Sites, Sites for projects, Infrastructure | The Execution Sites and HQ itself; what a fleet admin does on the machines is in the Fleet Console |

Providers, model choices and billing profiles are together because they are one subject for one person: which accounts the
organisation reaches AI through, which models people get, and who a cost belongs to. The same group is where an
organisation admin lands when the home screen says agents cannot answer yet.

Setting or changing any of these is an organisation admin's alone. A project's admins and each person narrow which models
may run for them from the project's settings and **Settings**, never from here ([lists](../models/lists.md)).

## Where in the code

| What | Where |
|---|---|
| The routes, the menu and the guard | `hq/src/admin/` (`admin.wasp.ts`, `adminMenu.ts`, `components/AdminGate.tsx`, `components/AdminMenu.tsx`, `manageReturn.ts`) |
| Where a former `/org/...` address went | `hq/src/admin/adminPaths.ts` |
| The right rail's top (you, Manage) | `hq/src/dock/RailYou.tsx`, `hq/src/shared/components/sidebar/mainNav.tsx` |
| The Overview | `hq/src/admin/pages/AdminOverviewPage.tsx`; `org/components/NeedsAttentionSection.tsx`, `TodaySection.tsx` |
