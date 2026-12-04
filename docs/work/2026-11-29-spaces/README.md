---
created: 2026-11-29
description: Spaces group an organisation's projects by department, product line or person; the project stays the trust boundary. Unit 1 of three, designed together with navigation (unit 2) and Service Requests (unit 3).
---

# Spaces

An **initiative**, the first of three units designed together and landed in order:

1. **Spaces** (this unit): spaces group projects; the project stays the trust boundary. One hq migration.
2. [**Navigation**](../2026-11-29-navigation/): one panel per place, pinned or floating, and the organisation page. No
   schema change.
3. [**Service Requests**](../2026-11-29-service-requests/): projects offer services, and requests carry work between
   projects; planning, published knowledge and live pages.

Each unit lands through its own pull request; each one's branch is built on the one before.

**It holds** [`spec.md`](spec.md), the design, with its feature files under [`spec/`](spec/). Its implementation plan is
[`plan.md`](plan.md).

**Its decision record** is [ADR-0229](../../adr/adr-0229-a-space-groups-projects-and-owns-nothing.md).
