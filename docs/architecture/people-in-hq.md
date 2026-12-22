# People, in hq

Part of [Identity and Trust](identity-and-trust.md).

- **Sign-in** is Wasp's username and password, with a session token the browser keeps in its storage and sends as a bearer header, not a cookie (`auth:` in `hq/main.wasp.ts`). Ten wrong
  passwords in 15 minutes from one address make that address wait 15 minutes (`hq/src/auth/signInLimit.ts`,
  middleware in front of Wasp's login route).
- **In a demo, a button signs a visitor in.** With `DEMO_MODE` set, a route that exists only then makes a visitor account with the member role, a viewer of the sample's private projects, and a random password nobody is shown, and signs it in; a short guard list refuses what a member could still do that would change who can get in, reach outside, start a container or make a project every visitor sees ([ADR-0186](../adr/adr-0186-a-demo-is-a-setting-of-the-install.md)).
- **There is no public sign-up.** hq refuses Wasp's own sign-up route (`hq/src/auth/refuseSignup.ts`) and
  creates every account itself, from an invitation (`hq/src/auth/inviteAccept.ts`; a single-use code, stored
  only as a hash, valid for 7 days). The very first admin comes in by a one-time first-admin link hq makes
  while it has no users: stored only as a hash, valid 24 hours, printed in hq's log from its configured
  address, replaced at every start, and accepted only while no user exists (`hq/src/auth/firstAdmin.ts`).
  There is no standing key in the configuration.
- **Every way back in is an admin, or HQ's machine.** hq keeps no email address. An admin makes a one-time
  password reset link (1 hour, single use, stored as a hash) for someone else; setting the password ends
  every sign-in that person had (`hq/src/auth/passwordReset.ts`). Someone who can run commands on hq's
  machine can do what no admin is left to do: `agenthix hq reset-password <username>` and
  `agenthix hq invite-admin` reach the running hq through a Unix socket in a folder only hq's own user can
  open (`hq/src/auth/machine/controlSocket.ts`), which inside a container is reached only by
  `docker exec`: the host service runs each command there (`host/src/hq/control.ts`). Each is recorded as
  made on hq's machine and announced to the organisation's admins.
- **Getting in, in the browser.** Both the first-admin link and an invitation open `/invite/<code>`, where the
  account is made. The first admin then goes through `/setup` (You, Your organisation, AI, a last look), once per
  hq: it is done when that admin finishes the last look, with or without models and voice, recorded on the organisation
  (`Org.setupCompletedAt`, `hq/src/setup/setupState.ts`), and an admin invited later is never sent through it.
  Every invited person goes through `/onboarding` (Join, You, then a last
  look; `hq/src/onboarding/onboardingFlow.ts`). `agenthix install` makes every secret, pairs hq with its
  site and prints the first-admin link (`host/src/install/`).
- **Links people send are built from hq's configured address** (`HQ_URL`), never from the sender's browser
  (`hq/src/auth/hqLinks.ts`).
- **Fleet admin** is a role apart from the organisation's (`User.fleetAdmin`, `hq/schema.prisma`;
  [ADR-0110](../adr/adr-0110-fleet-admin-is-a-role-on-hq-accounts.md)): it lets an account sign in to the Fleet
  Console, and in hq it shows a site's figures, versions and logs. The first account, made at install, holds it
  (`hq/src/auth/inviteAccept.ts`). After that only a fleet admin, in the Fleet Console, or a machine admin of hq's
  machine (`agenthix hq fleet-admin <user>`) grants or removes it — never an organisation admin — and every change is
  announced to every fleet admin and organisation admin (`hq/src/fleet/fleetAdminRole.ts`).
- **Organisation roles** are `ADMIN` and `MEMBER` (`UserSettings.role`, `hq/schema.prisma`). Whether someone
  may work is decided per project: a project's `VIEWER` sees its tasks and its `PLANNER` changes them, and neither has its work
  (`hq/src/projects/membership.ts`, `taskAccess.ts`; ADR-0102, ADR-0231); the platform tools that change the organisation itself have role floors (`ORG_ESCAPING_TOOLS`,
  `hq/src/server/identity/rolePolicy.ts`): creating an agent needs `ADMIN`; creating a project needs `MEMBER`, and then
  the same check as New project, that the person is an admin of the team space it goes in
  (`hq/src/spaces/projectCreateGate.ts`).
- **A project's two questions** are separate from the organisation's roles: who sees and changes its **tasks**, and who has its
  **work**. Its work is only its Members' and Admins', whom someone added; nobody joins by themselves. Its tasks are also seen by its
  Viewers and Planners, and by everyone in its space or in the organisation where its admins chose so; to anyone else the
  project does not exist. Both checks, the two shapes of a task and what ends with a role are in
  [project-access.md](project-access.md). A key names a project or a task only for someone who may know it exists: in every tool
  call, a project key and a task key resolve only within the projects whose tasks the acting person sees
  (`withProjectId`, `hq/src/server/controlplane/projectKey.ts`; `taskIdFor`, `taskKey.ts`), and with no acting person no key
  resolves. A key that resolves for nobody answers as one that names nothing, and an id is still held to the operation's own
  check. A project admin administers the project, not more run authority
  ([ADR-0062](../adr/adr-0062-people-are-members-agents-are-assigned.md),
  [ADR-0231](../adr/adr-0231-a-project-role-opens-its-tasks-or-its-work.md),
  [ADR-0232](../adr/adr-0232-an-open-project-shows-its-tasks-and-nobody-joins-by-themselves.md); `ProjectMember`).
- **Space roles** (`SpaceMember`, team spaces only) grant nothing in a project: a space's admins manage the space
  and create its projects, and no check of reading a project's work, acting in it or administering it reads a space role (being a space
  member only lets a person see the tasks of that space's projects that are open to the space). A space owns no storage
  or credentials, and no run acts as one
  ([ADR-0229](../adr/adr-0229-a-space-groups-projects-and-owns-nothing.md); [spaces](../concepts/projects/spaces.md)).
- **An organisation admin reaches inside a project they cannot see only by taking it over.** They see that every project but a
  person's own exists, as facts that carry nothing of its work (`hq/src/projects/orgAdminFacts.ts`); taking one over
  makes them its admin, is recorded as a project change and is told to everyone in it (`hq/src/projects/takeOver.ts`). It is
  also their way into the work of a project they do see: nobody raises their own role (`hq/src/projects/ownRole.ts`).
  No agent tool or run reaches it. A person's own projects and space are never shown to them.
- **Leaving** deactivates and deletes nothing: sign-in is refused, every session, pairing token and
  connection ends, and the person leaves every project and team space; it is never refused because of the projects
  they run, since the admin removing them takes over each one they were last admin of; erasing their own data is a separate act
  ([ADR-0100](../adr/adr-0100-leaving-deactivates-erasing-is-separate.md);
  [invite-auth.md](../concepts/auth/invite-auth.md)).
- **Conversation privacy**: a conversation held in hq is read by the rule of its home, decided in hq before anything is
  read: a personal or project conversation only by the person who opened it, admins included; a task's thread by
  anyone who has the work of its project. Its messages are encrypted at rest with hq's data key
  ([the conversation layer](conversation-layer.md#the-record)).
- **Chat privacy**: a chat's content is readable only by the person who started it, admins included.
  Within a boundary, members can see that a chat is running, with which agent, by whom and since when, but
  not what it says ([ADR-0041](../adr/adr-0041-chat-session-privacy.md),
  [ADR-0077](../adr/adr-0077-within-a-boundary-a-running-chat-is-visible-its-content-is-not.md);
  `hq/src/sessions/sessionEntitlement.ts`). This is enforced only in hq, since only hq knows people.

## Decisions behind this

[ADR-0041](../adr/adr-0041-chat-session-privacy.md) ·
[ADR-0062](../adr/adr-0062-people-are-members-agents-are-assigned.md) ·
[ADR-0077](../adr/adr-0077-within-a-boundary-a-running-chat-is-visible-its-content-is-not.md) ·
[ADR-0110](../adr/adr-0110-fleet-admin-is-a-role-on-hq-accounts.md) ·
[ADR-0229](../adr/adr-0229-a-space-groups-projects-and-owns-nothing.md)
