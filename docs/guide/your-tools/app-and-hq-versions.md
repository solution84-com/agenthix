---
title: App and HQ versions
description: Why the mobile app and HQ may refuse to work together, and which of the two to update.
sidebar:
  order: 9
---

The mobile app and **HQ**, your organisation's home in Agenthix, are installed and updated separately: the app from
where you got it, HQ by whoever runs it. So the two are often on different releases. What decides whether they can work
together is not the release but the version of the language they speak to each other, the **client protocol**.

## What the version says

The client protocol's version is two numbers, such as `2.2`:

- **The second number** moves when something is added. Each side uses only what both know, so an app and an HQ that
  differ only in it work together.
- **The first number** moves when something is removed or changed in a way the other side would misread.

HQ states its version before you sign in, so the app can tell at once whether the two can work together.

## The rule

| The app and HQ | What happens |
|---|---|
| Have the same first number | They work together |
| Have different first numbers | The app refuses, and says which side to update |

## Which side to update

The refusal names both versions and the side that is behind, for example: *This app speaks protocol 1.12 and HQ
speaks 2.0, too far apart to work together: upgrade this app.*

- **When it says to upgrade the app**, update the app from where you installed it, then open it again.
- **When it says to upgrade HQ**, ask whoever runs your organisation's HQ to upgrade it. They do it in the Fleet
  Console, as [Maintenance and upgrades](../running-agenthix/back-up-and-upgrade.md) describes. Until then, use HQ
  in a browser: HQ's own pages always match it.
