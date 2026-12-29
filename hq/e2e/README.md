# hq end-to-end tests (Playwright)

Browser-level end-to-end tests for hq's web app. Tool: **Playwright**
(`@playwright/test`). The mobile client lives outside this repository and has its
own tests there.

## Prerequisites

The suite runs against an **already-running dev server** — it does not boot one.

1. Postgres reachable and `DATABASE_URL` set in `.env.server`.
2. Dev server up: `./scripts/dev/start.sh` (or `npx wasp start`).
   - Client (Vite) and server (Express) are on the development ports in `core/src/ports/ports.ts`
     (`scripts/dev/start.sh` prints their addresses; all ports are in [`docs/architecture/ports.md`](../../docs/architecture/ports.md)).
3. Browsers installed once: `npx playwright install chromium`.

## Run

```bash
npm run e2e          # headless
npm run e2e:ui       # Playwright UI mode (watch / debug)
```

A spec that needs seeded data (`E2E_FILES_FOLDER`, `E2E_KNOWLEDGE_PROJECT_KEY`, `E2E_PRIVATE_PROJECT_KEY`, `E2E_TASK_FILES_PROJECT_KEY`, `E2E_PLACES_*`) skips when its variable is
missing. The full regression runs every seed first and sets `E2E_REQUIRE_SEEDED=1`, and then a missing variable fails the
spec instead (`fixtures/seeded.ts`).

Name the addresses if hq runs elsewhere, for example one started on free ports (the guide's screenshots do this):

```bash
E2E_CLIENT_URL=<hq's web address> E2E_SERVER_URL=<hq's server address> npm run e2e
```

## What's covered

| Spec | What it covers | Mutates state? |
|---|---|---|
| `canary.spec.ts` | `GET /health` (200, `{ status: 'ok' }` and nothing else) · `GET /api/auth/bootstrap-status` (boolean; the route is deprecated since 0.3 and stops working in 0.4) · unauthenticated `/` → auth page redirect + render | No |
| `github.spec.ts` | The GitHub screens: the GitHub page in the admin area (the App or its registration), Infrastructure's card linking to it, the old registration address, a project's GitHub section (needs `E2E_PROJECT_KEY`; skips without it) and the phone view | No |
| `login.spec.ts` | Sign in, invite-only notice, sign out, "Remember me" keeps only the username | Signs in and out |
| `shell.spec.ts` | The app shell on a wide screen: Home after sign-in, the navigation, its highlighting and collapse, the panels | No |
| `shellDock.spec.ts` | The app shell, continued: a place's sections beside the rail, the docked conversation, the right rail's views, Manage organisation inside the shell | No |
| `mobile-responsive.spec.ts` | The shell at 375px: no horizontal scroll, the drawer, full-screen panels | No |
| `projectsBoards.spec.ts` | The Projects screen: filters, empty states, Boards and Workspaces views, return to the list after a delete | The delete test (`E2E_DELETE_PROJECT_KEY`) |
| `taskPlanning.spec.ts` | Planning on a task's page: a subtask by its name in two projects, what a Planner sees of it and takes off, a parent in another project, a topic with someone named arriving live, New task as a Planner | Yes, in two projects of its own, deleted at the end |
| `planningLists.spec.ts` | Planning in the lists: the Parent column and its search over any project, one Status filter, a Planner setting a parent for ticked tasks, moving a card, a board without a word of what agents do, the sprint, and the roadmap's Timeline | Yes, in two projects of its own, deleted at the end |
| `products.spec.ts` | The product tree: Organisation › Products with the tree and a product's page, Delete with the product in use and its settings' parent, a project's Settings › Products, a task's products on its page and in New task, and the roadmap filtered and grouped by product; pictures each screen in light and dark into the unit's execution folder (not in CI) | Yes, in products and a project of its own, deleted at the end |
| `taskDelete.spec.ts` | Deleting a task needs a second, confirming click | Yes (`E2E_TASK_KEY`) |
| `executionSiteRegistry.spec.ts` | The registry list, the registration-token and device-code routes gone, project placement | Yes |
| `mobilePairing.spec.ts` | The mobile pairing page: QR, link, countdown, regenerate | Creates pairing codes |
| `chatStreaming.spec.ts` | An assistant reply streams over the socket | Yes; needs an agent with a runnable site |
| `workforceConfirm.spec.ts` | Confirming a workforce proposal returns to `/org` | Yes (`E2E_REVIEW_TASK_ID`) |
| `sessionPrivacy.spec.ts` | A conversation is readable only by the person who opened it — see below | Seeds its own data |
| `setup.spec.ts` | First-admin setup: the account, the organisation with its time zone, the AI step (a list of providers, the Add a provider pop-up with Agenthix Cloud greyed, *not available yet*, and Skip for now), the last look — see below | Yes, on a fresh HQ |
| `notSecure.spec.ts` | At a plain-http network address: voice greyed, a conversation started and a message sent, a link copied — see below | Yes |
| `workflows.spec.ts` | The Workflows screens: the panel entry after Automation, the section, a workflow, a version's full review, a run, and the phone view; the last three need `E2E_WORKFLOW_ID` (and `E2E_WORKFLOW_PROPOSED_VERSION`, `E2E_WORKFLOW_RUN_ID`; the run's card in a conversation needs `E2E_WORKFLOW_RUN_CONVERSATION_ID`) and skip without them | No |
| `secrets.spec.ts` | The Vault screens: the panel entry, the rotation notice's address, the two tabs, the Add a secret form (opened, never saved) and the phone view | No |
| `knowledge.spec.ts` | The Knowledge tool in a project: writing a page, the gate's refusals, Linked from, the section tree and property filters, New section, Needs fixing, History and Restore, Move, a conflict between two tabs, Delete and Recently deleted, a Viewer's read-only view; needs `E2E_KNOWLEDGE_PROJECT_KEY` from `fixtures/seed-e2e-knowledge.mjs` | Yes, in sections named for the run |
| `orgKnowledge.spec.ts` | The organisation's Knowledge (an admin writes and changes, a member reads), and a project's search over This project, Organisation or Both with each result marked; same seed | Yes |
| `filesFrame.spec.ts` | A file opened in the Files tool through HQ's open action and the relay: Markdown with a relative image and a sized image tag, code, a CSV table, an image and a PDF in its viewer; needs `E2E_FILES_FOLDER` from `fixtures/seed-e2e-files.mjs` (run on the site's machine), the development relay (`scripts/dev/relay.sh`) and, for the PDF, the files address | Writes its files into the administrator's own Files |
| `fileLinks.spec.ts` | A file's stable link: Copy link gives the place's address with the file and opens it in place; a gone file says so with its folder; a place someone can't see answers its usual "not found" without the file's name; uses the same seeded files as `filesFrame.spec.ts` | Reads the administrator's seeded Files |
| `workspaceView.spec.ts` | The full-screen workspace view: no HQ navigation, Live preview kept stopped, main's versions and Deploy…, a branch's changes and its diff, the Merge dialog's clash, a Viewer's disabled actions, a workspace without Git, and the laptop, tablet and phone widths; opens a real workspace (`E2E_WORKSPACE_ID`, skips without it) and answers the branch operations itself | No |
| `conversationPhotos.spec.ts` | Photos and files in a conversation: ＋ › Photo or file adds a picture to the tray, sending keeps it in the place's *Shared in conversations* and shows it in the message, the stand-in model sees it; a provider refusing the picture is asked again without it and the message says so; needs a site answering for the administrator's own space | Yes, writes into the administrator's own Files |
| `attachments.spec.ts` | A conversation's photos and files: a photo and a text file added with ＋, sent, shown and opened in the full-screen view; a file too large and one of a kind not taken refused, saying why; a thumbnail hq's relay can't serve, with Try again; Upload in a task's Files tab (needs `E2E_TASK_FILES_PROJECT_KEY` from `fixtures/seed-e2e-knowledge.mjs`); a message's file's ⋯, Photos and files from the conversation's ⋯, Copy to… with its folder picker and *Open in <place>* (a site answering for the administrator's own space), a refused Copy to… and a failed Download made on purpose; talks on the stand-in model, and reads through the development relay | Yes, writes into hq's conversation store, the administrator's own Files and the task's folder |
| `artefacts.spec.ts` | Artefacts, made present by `fixtures/conversationRecords.ts` (the record and its files written through hq's store, no model or site): the card, the view by its own address, a page drawn inside the platform's wrapper with its own scripts run and a link out asked first, Chat pinned to the conversation, the dock still hearing the conversation after the view closes (stand-in model), the conversation's list with Delete, Recently deleted and Restore, Your artefacts, Copy to… (a site for the administrator's own space), and four failures made on purpose. Runs on hq's machine with hq's `.env.server`, and needs the development relay | Yes, writes conversations and artefacts into hq's database and conversation store, and copies into the administrator's own Files |
| `comments.spec.ts` | Comments on a place's file: Comments mode of the full-screen view on a Markdown file, ＋ Add on a block, its pin, a thread with a reply, two comments at one spot as one pin with a count, Resolve, Open and Resolved, Escape; Mention with its chip in the box and in the sent message, the chip opening the comment, and a reply from the thread going to that conversation (stand-in model). Writes its files into the site's storage (`fixtures/placeFiles.ts`, `SITE_ROOT`) | Yes, files in the administrator's own Files (`e2e-comments/`), comments, conversations |
| `commentsParts.spec.ts` | Comments on each kind of part: a table's cell, row and column, whose pins stay with their rows when sorted; a page artefact's heading picked inside the page and marked so, a link not followed while picking and asked for after Cancel; a place's file changed while open, said in the panel with no pins until *Show the new version* | Yes, as above, and an artefact |
| `conversationMembers.spec.ts` | The header every conversation shares, Members and adding someone: the starter is its admin and adds a person, *Agents answer only when mentioned*, a conversation of people only, Make admin and Remove, and an add and a Make admin that do not reach hq | Yes, conversations and members |
| `conversationParts.spec.ts` | A conversation two people are in (the collaboration spec's *One timeline*): who can read what is typed; work in a project the operator is not in (`E2E_PRIVATE_PROJECT_KEY`, records from `fixtures/partRecords.ts`) as a marked block with *Reply in* for the administrator and one line in place of the answer for the operator; Share for a message and for an artefact, and a share that fails; the Add warning and the newcomer's line; the Only you block's memory note; a place lost while open; live voice refused with two people | Yes, conversations, channels, shares and a project per run for the lost place |
| `collaborationFinding.spec.ts` | Finding a conversation by where it worked: a project's Conversations tab, a pinned project's list in the chat's right nav (it pins the project for the administrator), New conversation's *With* and *Where*, and the way-in card | Yes, conversations, and a pin |
| `agentConversations.spec.ts` | Agent conversations on a task's page (a held answer's card, its line for anyone else, a failed ask, a refused *Let it in*) and *My agent conversations*; hq's answers are given in the browser, on the first task of `E2E_TASK_FILES_PROJECT_KEY` | No |
| `taskSteer.spec.ts` | Steer on a task whose run hq holds as going: the box beside Stop, a refusal with hq's reason, and no Steer for a Viewer; no site runs it, so the main path's delivery is answered in the browser (delivery itself is the cross-app and site container suites') | A task per test, put back to no run |
| `spaces.spec.ts`, `spacesChanges.spec.ts` | Spaces' main paths (the second file holds the tests that change the sample) on the sample organisation Fernhill (`fixtures/spacesSample.mjs`, which the spec loads itself and which `node e2e/fixtures/spacesSample.mjs` loads for a walk): the switcher and All spaces; Finance as its admin, as someone in one of its projects, as someone in neither and as an org admin; New space; New project in Finance; People's last-admin refusal; Close and Reopen; Move from a space's Projects list with its preview; the take-over; Remove with a project its person is the last admin of. The sample refuses any database but a test one or the development one on this machine | Yes: the sample, kept, and what each changing test makes for itself, named for the run |
| `computers.spec.ts` | The Computers screens: a project's Computers page with one working, one waiting, one that can't save its work and one that ended, where none can run, and the organisation's settings. The test answers for hq, since a real Computer needs a Site that can run virtual machines | No |
| `projectAccess.spec.ts` | Who sees a project's tasks and who does its work: its Overview, adding a Planner, the confirm before the work is taken away, showing its tasks to the organisation and taking them back, whom to ask in place of Join, and the take-over; on the same sample as `spaces.spec.ts`, so it needs an answering site | Yes, in a space it makes |
| `install/walkthrough.spec.ts` | HQ as installed, run by `scripts/install-test/run.sh` — see below | On the test's own install |

The canary is deliberately **read-only** so it needs no test-data setup. It
proves the harness wires up end-to-end: server API, the React app, the router,
and the auth guard. Every spec that signs in uses the seeded e2e accounts and the
helpers in `fixtures/auth.ts`; a spec whose data is not there skips rather than
fails.

No spec calls a real model. `playwright.config.ts` starts a stand-in endpoint on a free port it chooses when it loads (`E2E_STAND_IN_PORT`)
(`scripts/install-test/stand-in-model.mjs`), and the `stand-in` setup project, signed in as `e2e-admin`, adds it to the
organisation's providers (an own OpenAI-compatible endpoint) and makes it the default model for
the run; `stand-in-teardown` removes it and puts the defaults back. An organisation that already has an own endpoint is
left as it is.

No spec reaches a vendor either. HQ checks a provider's key with its vendor before it stores it. A model provider is
added as an own endpoint at the stand-in, which answers the check. The speech vendors (AssemblyAI, Inworld) can only be
checked at their own address, so the specs and recipes that add them answer the browser's add-provider call themselves
(a route intercept, `fixtures/voiceProviders.ts`) or leave the form unsaved, and put the provider in the database with an
obviously fake key (`fixtures/add-provider.mjs`, which reads `DATABASE_URL`, else `.env.server`). Such a provider is dated
so that HQ never re-checks it with its vendor.

## Feature flags: as shipped, and a feature's own group

Every spec runs as shipped (adr-0236). The e2e server is a development build, where a flag at preview is on with no
switch, so the seed (`fixtures/seed-e2e-users.mjs`) sets the organisation's switches to production's values: every flag
off. A feature's own specs switch its flag on around their group with
`withFeature(flag, test => { … })` (`fixtures/withFeature.ts`), through the *Features* screen's operation as the e2e
administrator, and put it back after each test. The switch is the organisation's, so a spec file with such a group
runs its tests in one worker, in order, with the feature's hidden-while-off tests beside the group, inside
`withFeatureOff(flag, test => { … })`, so they hold in the Preview pass too. A group's test opens its own page:
the file's own `beforeEach` runs before the group switches the flag, so a page it opened shows the flag as it was.

A group holds its flag while each of its tests runs (a folder in the machine's temporary folder, per hq), so a group of
the same flag in another file waits rather than switching it under the first; groups nest, a test inside two holding
both. A failing test in the group of a flag in development is recorded and reported as skipped, with a screenshot of
the page as it failed in its output folder (`development-failure.png`); the run's end lists it under
*Failures in development*: it is reported and never blocks. The Preview pass, which *Checks* and the full regression run
only while some flag is at preview, seeds with `TEST_PREVIEW_FEATURES=1` (`e2e-stack.mjs --flags preview`), which
switches every flag at preview on.
A test whose screens follow a flag it does not switch calls `holdFeature(flag)` in its `describe`, outside any group:
it holds that flag as the run set it and says whether it is on, so the test looks for the screen that flag gives. Holds
are taken outermost first, so two files never wait on each other.

A timed-out test in an in-development group is recorded but still fails (a timeout can't be turned into a skip), and
Playwright names every test of such a group by `fixtures/withFeature.ts`'s line, so a rerun by file and line finds none.

## At an address that is not secure (the `not-secure` project)

A browser gives some features (`crypto.randomUUID`, the clipboard, the microphone) only to a secure page: https, or
`localhost`. HQ is also opened over plain http at a network address, where they are missing, so the `not-secure`
project serves the same dev server at a made-up name, `hq-e2e.local`, that Chromium resolves to this machine
(`--host-resolver-rules`). It runs `notSecure.spec.ts`, which first checks the page is not secure, and the specs that
send a message and copy text (`chatStreaming`, `mobilePairing`). `npm run e2e` runs it with the rest; on its own:

```bash
npx playwright test --project not-secure
```

Checks also fails when browser code uses one of these features directly instead of through a helper that handles
its absence (`node scripts/check-secure-page.mjs` at the repository's root).

## HQ as installed (the `install` project)

`scripts/install-test/run.sh`, at the repository's root, uses the images the image start test keeps (building any whose content key has no image yet), installs HQ at this machine's network
address over plain http under a namespace of its own, and runs `install/walkthrough.spec.ts` against it: the first
admin made, a message sent to a stand-in model (no real model is called), the speech providers put in as described
under the setup spec below, a conversation opened and the Fleet Console opened. It runs beside an installation already on the machine, refuses when a port it was told to use is taken, and removes only what it made. Without it, the
project skips.

## The user guide's screenshots

`e2e/guide/` holds the recipes that capture the screenshots shown in `docs/guide/`. They are their own Playwright
projects (`guide`, `guide-fresh`; the default `chromium` project skips them), run against separate `_guide`
databases by `npm run guide:screenshots`, and compared with the released pictures the guide links by `npm run guide:compare`. How to
write a recipe is in [`e2e/guide/README.md`](guide/README.md).

## The thread harness

`e2e/harness/` mounts the real conversation thread on a page of its own, with a scripted reply and no hq, site or
database, served by Vite on a free port, and measures how the thread moves on every frame: that the follow glides,
the room under a reply's newest line, and that nothing moves when a reply ends or overrides the person's scroll. It is
not part of this suite: run it with `npx playwright test -c e2e/harness/playwright.config.ts` (each browser
installed; `--project chromium` for one), and type-check it with `npx tsc -p e2e/harness/tsconfig.json`. Each run
writes its frame log and measures to `test-results/`. To watch it, serve it with
`npx vite --config e2e/harness/vite.config.ts` and open `/?mode=typed` or `/?mode=voice`, then press **Send**.

## Test data (not isolated)

The integration suite is isolated: `npm run test:integration` runs each worker on
its own database (`agenthix_w1_test` … `_w4_test`, created by
`scripts/test/with-test-db.mjs`) and starts each test from an empty database. The
**e2e** suite is not: it runs against the dev server's own database, signs in with
seeded accounts (`fixtures/auth.ts`, `fixtures/seed-e2e-users.mjs`) and has no
browser-level reset. Several specs change data, so never point it at a database
whose data you need.

A run first checks that both seeded accounts can sign in (the `seeded-accounts` project) and stops with
what to run if they cannot, so a database that was just reset does not fail every spec at sign-in and trip
the sign-in limit, which then refuses the whole run for 15 minutes.

## Test level per finding

Not every audit finding belongs in the browser. Data-path findings are proven
faster and less flakily at the **integration** level (`npm run test:integration`,
each test on an empty database); only genuine UI behaviour needs **e2e** here.

| Finding | Level | Status |
|---|---|---|
| F-005 session delete cancels active runs first | integration | done — `src/sessions/__tests__/deleteTaskSession.integration.test.ts` |
| F-012 risk-rule auto-rejection enforcement | integration | planned |
| First-admin setup: invite link → account → organisation → AI → last look → Home | e2e | `setup.spec.ts` — needs a fresh HQ and its one-time link (`E2E_FIRST_ADMIN_LINK`) |
| F-003 project / board / task mutations, drag-and-drop | e2e | partly — `projectsBoards.spec.ts`, `taskDelete.spec.ts`; drag-and-drop planned |

## Conversation privacy (`sessionPrivacy.spec.ts`)

The first **mutating** spec in this suite, and the first with an auth fixture.
`sessionPrivacy` covers the conversation-privacy rule (ADR-0041, ADR-0096) across two users, including the live
socket path a read-only check cannot reach. A conversation in a person's own space is held in hq; the spec checks that
another person, an ADMIN included, gets a not-found for it, never sees its messages in any listing, and receives
nothing from its live socket room. Shared sign-in helpers live in
`fixtures/auth.ts`.

**It needs two throwaway accounts** — `e2e-operator` (an organisation Member) and `e2e-admin`
(ADMIN) — created with the app's real password hashing, so the login path is
genuinely exercised rather than stubbed. Existing accounts are never touched.

```bash
# one-time setup (needs DATABASE_URL from .env.server)
export $(grep -E '^DATABASE_URL=' .env.server | xargs)
node e2e/fixtures/seed-e2e-users.mjs
node e2e/fixtures/seed-e2e-data.mjs        # prints the env vars the specs need

E2E_CONVERSATION_ID=… E2E_AGENT_ID=… npx playwright test e2e/sessionPrivacy.spec.ts

# remove the accounts and their data again
node e2e/fixtures/cleanup-e2e-data.mjs
```

`seed-e2e-data.mjs` writes the operator's conversation and one message into hq's database, sealing the message with
hq's `SECRETS_MASTER_KEY` (read from `.env.server`). The fixtures reach **two databases**: hq's holds the accounts,
the organisation and the conversation; the site's holds workspaces, so `seed-e2e-data.mjs` and
`cleanup-e2e-data.mjs` read the site's database address from `SITE_DATABASE_URL` (never the ambient `DATABASE_URL`,
which is hq's), else from `DATABASE_URL` in `../site/.env.server`; with neither, the site's part is left out. The user
seed also creates an organisation if the database has none (a booted hq makes
one itself); cleanup leaves it.

## First-admin setup (`setup.spec.ts`)

Setup runs once per HQ, so this spec needs an HQ with no admin yet and that HQ's one-time link
(`/invite/<code>`, printed in its log or by `agenthix hq invite-admin`). Nothing seeds the link; pass it in.
Without it the spec skips. It makes its own account, so run it before `seed-e2e-users.mjs` on that HQ.

```bash
E2E_FIRST_ADMIN_LINK=<hq's address>/invite/<code> npx playwright test e2e/setup.spec.ts
```

It takes Your own keys (Agenthix Cloud's card is checked to be disabled with *not available yet*), adds an own
OpenAI-compatible endpoint at the stand-in model as the model provider, and the two speech providers as described under
the stand-in above; for those it runs `fixtures/add-provider.mjs`, which needs `DATABASE_URL` and `SECRETS_MASTER_KEY`
(from the environment, else `.env.server`) to be the HQ's under test. The install walkthrough does the same in the
install's database, from inside its hq-server container (`scripts/install-test/speech-provider.cjs`, fed to `node` there
by `docker exec`), so the install's database address and secrets key never leave it.

**One honest limitation.** The socket test asserts that a non-owner receives no
events after subscribing to another person's conversation room. With no reply
actively streaming, it cannot distinguish "the join was refused" from "nothing was
happening" — it is a wiring smoke check. The join's rule is covered by the unit tests of
`src/conversations/coordinator/socketRoom.ts`, and the session, task and board rooms by the integration test
`src/server/__tests__/socketRooms.integration.test.ts`, against the real test database.
