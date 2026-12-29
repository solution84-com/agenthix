---
name: Environments and secrets
description: A project's secrets and variables are kept in environments. A workflow names the one it uses, and a Computer gets one only where a project admin has said it may, after proving who they are.
created: 2026-12-24
---

# Environments and secrets

An app needs settings to run: a database's password, a provider's test key. Today only an approved workflow's step is given a secret. In a Computer the app is code that agents keep changing, and it must hold the real value to work, so no approval or masking can hide the value from them. **A Computer is therefore given only what is acceptable for agents to read, and a person decides which that is.**

## 1. Environments

- A project defines its own: Development, Staging, Production. Each holds its own value for a name, so `DATABASE_URL` can differ between them. Variables follow the same environments.
- **What a project has today moves once into one called Default.** Workflows that name no environment go on using it.

## 2. Workflows name the environment they use

- A deploy names Production, and a test Staging. Which one a workflow uses is part of what a person approves: changing it needs a new approval.
- A step is given only that environment's values, and never another's when a name is missing there. The run stops and says which name is missing, and where.
- Everything else about how a step gets a secret stays as it is.

## 3. *Computers may use this environment*

- One switch per environment, off by default. No migration and no agent turns it on.
- **Only a project admin turns it on, and proves who they are again first**, after a warning that says:
  - agents, and code they write or install, can read every secret and variable in it, ones added later included
  - so can everyone who works in the project, though the Vault shows a value to no one
  - what agents read can reach their model provider
- It shows who turned it on and when.
- **Turning it off** holds from the next Computer. One that runs has the values already, and is said to need a restart. Whatever read them still knows them, so replacing them where they were issued is the only way back.

## 4. What a Computer gets

- One marked environment, or none. With one marked, it is used. With several, whoever starts the Computer picks. An environment that isn't marked reaches no Computer by any path.
- The choice is its Site's to carry and hq's to decide. The values are written nowhere that outlasts the Computer.
- No workflow approval is needed: the switch is the decision.

## 5. Proving who you are

An admin types their password before a setting like this one changes. It is good for five minutes and for the browser it was typed in. Wrong passwords count towards the limit that changing a password has. It is built once, so that other settings may ask for it later.

Signing in again with an Agenthix account doesn't count. Agenthix Cloud may send a person straight back without asking them anything, and doesn't say whether it did, so it would prove nothing about who is at the browser. Everyone in hq has a password: an account is made only with one, and linking an Agenthix account keeps it.

Someone who always signs in with their Agenthix account may have forgotten it. Under the password field the dialog says so, with the way on: "Forgot it? Another admin can make you a reset link in Organisation › People." An organisation's only admin is told the command to run on HQ's machine instead, `agenthix hq reset-password <username>`. Setting a new password signs them out everywhere, which the dialog says too.

## 6. Not in this unit

Sign-ins for websites that Agenthix fills in for an agent.
