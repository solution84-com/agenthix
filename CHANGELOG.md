# Changelog

All notable changes to Agenthix are listed here, newest first, in the form of
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Each entry is written for the people who use or run
Agenthix, not for its developers. The rule for when an entry is written is in
[`CONTRIBUTING.md`](CONTRIBUTING.md#the-changelog).

## [Unreleased]

## [0.3.0] - 2026-12-30

### Added

- **A site can run on several Linux machines.** A fleet admin adds one on the site's page in the Fleet Console, and it stays
  one site to everyone else. A project's files stay on one machine, and its agents work on another when that one is full.
  A machine can be taken out again once it is empty: its projects move first, every file checked, and its Computers push the
  work in their Git workspaces. If one can't move, the machine stays and its page says why.
- **A site of several machines is backed up every hour**, each machine's backup on another. A lost machine's projects are
  restored from the site's page, and `agenthix backup recovery-key` makes the key for losing the first machine.
  If the machine comes back, its own files of those projects are kept as older copies, which its page names,
  and deleting a project or erasing a person says where such copies stay. An earlier night
  can be restored while every project is on the machine it was on that night. No project moves while an upgrade is checked.
- **Projects can have Computers**: Linux machines of their own on the site, where agents build and run your apps with Docker and
  admin rights. Each piece of work has its own folder and branch there, and unsaved work is pushed before a Computer is
  released. A site isn't erased or moved while one runs on it, unless you choose to lose that work. You review and merge its branches in the workspace, as any other. You open an app that runs on one in your own browser. An organisation admin turns them on under **Settings → Computers**; they need a Linux site with virtualisation.
- **Secrets and variables can be kept in environments**, such as Staging and Production, each with its own values. A workflow names the one it uses, and changing that needs a new approval. What you have today is in **Default** and works as before.
- **A project admin can let Computers use one of its environments**, so that apps there have the settings they need. It is off until they turn it on with their password, because agents can then read those values.
- **A site has a name of its own**, given when it is added and changed with **Rename…** on its page.
- **An agent whose site has no room waits its turn** and says so.
- **Recent errors lists the runs HQ refuses** before they reach a site, such as one for a closed project or a person without access, with what to do.
- **An address with nothing at it says so, with a way on**, instead of an error box. Something that doesn't exist and something you may not see read the same.

- **Home and each project's Overview show what needs you**: questions, issues that stopped work, what is in progress and what is next, with four counts at the top.
- **Agents can ask you questions**, with options and what they recommend. A question lets you choose one option or several, and you can always answer in your own words. You answer on Home, the Overview, the task, or from any page under **Questions** on the right rail. Badges say about how much work waits for your answer and how long the answer takes you. A question that no longer needs you is withdrawn, and stays on record as that. An agent that asked while
  working on a task carries on by itself once you have answered. Your browser can tell you of a new one, if you turn that on.
- **Each project has Events**: its decisions, releases, incidents and changes of plan, with who decided and why, beside the milestones, sprints and people HQ adds itself.
- **Each project has a Status update and artefacts of its own**, which its agents write and everyone who works in it reads. A routine can write the update; it is off until you turn it on.
- **An agent you use outside HQ can keep a project through your connection**: be a task's agent, say how its work goes, ask questions, and write events and,
  with the new **Read pages** and **Write pages** permissions, Knowledge, artefacts and the status update. Both are off on every connection, and a connection's permissions can now be changed.
- **Working with you**: say once when you're around and how agents should work with you.
- **A project's Tasks can show who owns each task**, under **Fields**, and be filtered by owner.

### Changed

- **Breaking: a site on Linux runs in K3s, a small Kubernetes, which the install sets up.** An installation of 0.2 on Linux
  keeps running in Docker after the upgrade, without several machines or Computers, until you bring it back from a backup or move it: [the steps](docs/guide/running-agenthix/backups-and-restoring.md#from-02-on-linux). On a Mac nothing changes: it runs in Docker.
- **Breaking: a site in K3s can't reach a model server on its own machines.** If you run a model yourself, run it on a machine
  outside the site and use that machine's address. A site on a Mac still reaches one on the same Mac.
- **Breaking: more names are refused for a workflow's variables.** A variable can't have a name that the Docker client reads for
  its own settings: `DOCKER_CONFIG`, `DOCKER_CONTEXT`, `DOCKER_CERT_PATH`, `DOCKER_TLS`, `DOCKER_TLS_VERIFY`, `DOCKER_API_VERSION`,
  `DOCKER_AUTH_CONFIG`, `DOCKER_DEFAULT_PLATFORM`, `DOCKER_CUSTOM_HEADERS`, and any that starts with `DOCKER_CLI_` or
  `DOCKER_CONTENT_TRUST`. `DOCKER_HOST` was refused already. A workflow that uses one no longer starts: add the variable under
  another name, and approve a version that uses it.
- **An upgrade or a restore that goes wrong is taken back.** HQ or the site is locked and its agents stopped, a
  backup is taken and checked, and nobody is let in until what was changed runs well. Otherwise it goes back by itself. HQ's address shows
  a page meanwhile, and tasks whose agents were stopped start again by themselves. If it can't go back, it stays locked and says why:
  `agenthix hq unlock` tries again, and `agenthix hq restore` lets you choose a backup.
- **A project's page says why its runs wait** while its site is upgraded or restored, or its files move to another machine, and since
  when. Tasks that wait start again by themselves.
- **An HQ or a site that is suspended isn't upgraded or restored** until it is resumed.
- **A Mac is for one person, and Windows isn't supported yet.** Teams run HQ on Linux. An installation moves from a Mac to
  Linux by backup and restore.
- **"For" on a task is now Owner**, and anyone who works in the project can change it. An agent doesn't start with a new owner's access until they have read the task, unless they took it themselves.
- **A task's start time runs as whoever set it**, and setting one no longer changes the task's owner.
- **Changes made through a connection name it and its person**, such as "Claude Code, for Avery". A connection that has **Change tasks** can now also ask questions, add events, report on work and change *Working with you*.
- **The Roadmap's timeline opens sooner under No milestone** in projects with thousands of tasks.
- **Pictures and covers no longer load again on every page.** Your browser keeps each for a few minutes.
- **When something you confirmed fails, the question closes and one message says why**, for providers, secrets, Library assets and skills.
- **A large JSON file's folded records show their first values**, and its text view ends at a whole record.

### Fixed

- **In a shared conversation, a message sent again, and what HQ writes there about a branch, an answer or a proposed skill, stay in the part they belong to.**
  In 0.2.0 and 0.2.1, using **Try again** in a part that only some people read, such as **Only you**, could show the message to everyone in
  the conversation. So could some cards and lines HQ adds about work done there. Please upgrade. Until you do, type the message again
  in the same part, and keep work that not everyone may read out of shared conversations. Upgrading doesn't remove what has
  already appeared: one message can't be removed, but an admin of the conversation can delete the whole conversation.
- **A run that waits more than 15 minutes for its turn starts when it comes.** It used to fail.
- **A run that starts while the host service is starting again waits for it**, for up to a minute. It used to fail at once.
- **A task run keeps the person it started with.** If the task gets a new person while it runs, the run doesn't take on
  their access.
- **Closing a project that fails part-way leaves it as it was**: open, with its tasks back in line and their start times kept.
- **One skill proposal can't be published twice** when two reviewers accept it at the same moment.
- **A restore that stops partway can be run again.** The machine no longer counts as installed, and `agenthix status` says what to do instead of suggesting an install.
- **A restore says how to give HQ this machine's address**, where HQ's was the number of the machine it came from.
- **A workflow run ends in HQ even when some of its output could not be scanned for secrets.** It used to stay running.
- **The limit of 24 unsent photos and files holds** when several are uploaded at once.
- **Removing someone from a closed project no longer asks where their tasks go**: they wait, as the project does.
- **Deleting a project removes its notifications and the voice recaps that could summarise it.**
- **A request that reaches a closed conversation is declined at once**, and after HQ restarts a read you had approved runs without asking again.
- **A refused request to another agent leaves no empty conversation behind.**
- **A restored night stays as it was restored**, also when an upgrade before it had failed and could not be put back.
- **HQ or a site doesn't move while an upgrade of it has not ended**; it says how to end it first.
- **A malformed New project request gets a clear refusal** instead of a server error.
- **A task held because its person lost access needs only those who work in the project.** It no longer counts as needing the
  person who lost access, nor in the counts across projects; they see it in that project's Workroom, boards and card.
- **On a phone, going back straight after closing the menu**, or after choosing the page you are already on in it, takes you to the page before. A quick back used to stay on the same page.
- **The GitHub page says “Waiting for GitHub…”** while it checks for the installation you just made.
- **Importing an agent from a file that isn't a readable ZIP archive says so**, instead of a server error. An archive in the ZIP64 format is refused; make it again as a plain ZIP.
- **A request leaves Needs you as soon as it is answered or replaced**, for everyone it went to. Some stayed until the list was next opened, and Home could count one the list no longer showed.
- **A tool request from a message in a task's session is listed under Needs you** until it is answered. It used to disappear at once unless the task itself was waiting too.
- **In a conversation, an agent finds what its background work can do**: make an artefact, run a workflow, set up a routine or
  use a Computer. It used to say that it couldn't, unless the conversation was a task's.
- **A failure says who failed.** “HQ did not answer” is said only when it didn't; a refusal, something that is gone and HQ's own error each say so.
- **Losing the connection to HQ while you save keeps the page and what you typed**, and says so where you pressed. Signing out works with HQ away too.
- **A failure in a conversation is in plain words and goes once it is over**, so no **Try again** is left that does nothing.
- **Your space, New task in… and Recent say when they can't be read**, with **Try again**, instead of “Loading…” for ever.
- **A task's Files tab says when it is loading**, and the way back up from a folder stays when the folder can't be listed.
- **An agent's page says when its site is the one that is away**, instead of blaming HQ.
- **Lists that could not be read no longer look empty or show 0**, and what is shown says when it is out of date. Remove team no longer leaves out the choice of the next default agent.
- **The @ picker says when a place's site isn't answering**, instead of “No files match”.
- **The keyboard stays in the phone's menu while it is open**, and a screen reader hears why a panel can't be kept open.
- **“Not up to date” no longer pushes the page down** on Boards, Routines, Workrooms and the conversation list.
- **The live demo's links can be told apart**, and each says it opens a new tab.
- **With dark chosen, HQ is dark from the start**, without a light flash while it loads.
- **The workflow reviewer no longer warns about a token set for one command**, as HQ's own starters do.
- **The workflow reviewer answers with models that think first.** With some it gave no answer, so the version was marked to look at closely.
- **An erased site can be brought back within its 30 days**, with `agenthix site restore`. Its own backup was refused. An erase that was cut short now lists the backups it had put away.
- **A model changed through a connection shows in Activity**, and what **Change tasks** allows is said in full.
- **New task says when a project's sprints or fields can't be read**, with **Try again**, instead of leaving them out.
- **The count of records shown for a large JSON file is right** when the file holds several lists.

## [0.2.1] - 2026-12-20

### Added

- **Operational work has a place on the Roadmap.** For what has to be done whatever the plan says, such as a patch, a certificate or a backup,
  choose **Operational** in a task's **Milestone**. It counts toward no milestone. The Roadmap shows how much is open, how long the oldest has been,
  and at most five of them; **Show all** lists every piece of it, open and done, archived tasks too. Agents set and read it with the task tools.

### Changed

- **A fix may also add something small**, until version 1.0.0. Fixes apply by themselves unless you turn that off, and never take anything away.
- **A status on the Roadmap has a colour**: blue in progress, green done, grey before that, on the cards of Cards and Flow. The word is always there.

### Fixed

- **The Roadmap counts every task.** Tasks in no epic and no milestone were left out of Cards and Flow without a word, and a project with only such
  tasks wasn't there at all. They are now a card, **Ungrouped tasks**, under **No milestone**, which has a total too. It opens a list
  where you give several a parent at once.
- **An agent can't take a task off a released milestone** by naming the task's own parent in the same change.

## [0.2.0] - 2026-12-18

### Added

- **Planning across projects.** A task can go under any other task, in any project, up to eight levels, and its page says how far everything
  beneath it is. A type is a label: an epic runs, has a start time and goes into a sprint as any task does. Every project
  also has the type Initiative.
- **Milestones for any task, and the Roadmap.** A task of any type and any project can be due for a milestone, which has a
  page of its own and can be released. The Roadmap shows their epics and initiatives, by project or by date, as cards,
  as what waits for what or over dates, and you can add to it there. Its tasks in no epic are a list of their own on the milestone's page, where you
  give several a parent at once. Its **View** panel, docked or not, chooses whole spaces or
  projects found by name, and filters by several values at once.
  HQ says when a task is at risk, and why.
- **A Planner role.** Someone adds and changes a project's tasks and milestones without seeing its conversations, files or runs.
  A Viewer and a Planner are told at the top of a task's details what their role lets them do and whom to ask for more, and
  see what they can't change as plain text.
- **Comments on a task by topic.** Each can be resolved, edited or made a subtask, and @ names a person, who is told.
- **A project's Overview answers three questions:** is it on track, what needs attention, and what is happening now.

### Changed

- **Nothing is greyed for your role, a closed project or a released milestone.** What you can't do isn't offered, and the
  page says why once. Where a project has no admin left, the organisation's admins are named as whom to ask: everyone may
  now see who they are.
- **Breaking: a project's Viewer sees its tasks, and no longer its conversations, files, runs or results.** A Viewer can now
  comment on the tasks. What to do: in each project's Members, make a **Member** of every Viewer who needs to read the
  work, and choose **Planner** for those who only plan. Nobody is changed for you, since a Member may also change the work.
- **Breaking: a project open to its space or to the organisation shows those people its tasks, and nobody joins a project by
  themselves.** They see its tasks and comments and can comment; its work is only for the people its admins add. What to do:
  before you let people in, look at **Who can see its tasks** in each project's Settings and choose **Only its people** where its tasks are not
  for everyone, and add those who used to join. A new project starts with only its people.
- **Breaking: an agent's run no longer comments on its task.** It states its result, which is kept with the run for the
  project's Members and Admins, and a person can share it as a comment. What to do: where instructions you wrote for an agent tell it
  to comment on its task, tell it to state its result instead. Take the updates the Library offers for the built-in agents, since an
  older copy still tells them to comment.
- **Breaking: install 0.2 fresh; an installation from 0.1 is not upgraded.** A place's files are kept in a new shape
  on its site: what agents can write is in one folder, and its knowledge and each repository's main sit beside it,
  where no agent's container can reach them. Nothing moves files from the 0.1 shape. Before you install 0.2, copy out
  any files worth keeping (a project's Files, workspaces and task files, and the knowledge pages), install 0.2 fresh,
  and copy them back in by hand.
- **Breaking: the mobile app must be updated with this release, and every part of an installation is upgraded together.** An app
  from before it is told to update and shows nothing else. HQ and a site, a host service or the Fleet Console work together
  only on the same major version of their protocol: one that is behind is refused, and says which side to upgrade. What to do:
  upgrade HQ, every site and every machine's host service in one go, and ask people to update the app.
- What a task has is called its **Status**; a column is a board's.
- A project's **Timeline** is a view of its **Roadmap** now, and every project's roadmap has one. Its old address opens it there.

### Removed

- **Join**, on a project's card and page. Ask one of its admins to add you.
- The choice of an icon for a task type. A type shows as its name.
- The Artefacts tool in a place's Files, and the `artefacts/` folder agents wrote into. What an agent made there in
  0.1 is not carried over.

### Fixed

- `agenthix status` says "today", not "last night", for a backup taken minutes before it is read in the small hours.

## [0.1.0] - 2026-11-17

The first release.

### Added

**Setup and sign-in**
- Installing on your own machine or a server, with one installer and an `agenthix` command for what comes after.
- A guided setup of your HQ: your administrator account, your organisation, how agents reach AI models and voice
  (now or later), and a final check of everything.
- Sign-in with a username and password, invitations to join, recovery of the administrator's access, and passwords
  that people can change or reset.
- Roles, teams and an admin area for the organisation.

**Conversations**
- Conversations with agents in a chat panel beside whatever you are looking at, with replies that stream in, files
  and images in the message, voice, and Try again when a reply fails.
- A lead agent, Kernel, that every organisation starts with, and Your space: a personal place for each person, with
  their own projects, memory and Vault.
- Voice that lets you finish a thought before the agent answers, and says something short while a slow reply comes,
  with one setting for each person, Adaptive voice.
- Notifications, and a phone-friendly layout.

**Tasks, boards, sprints, routines and runs**
- Projects with their own members, tasks by type and column, boards, custom fields and sprints with a timeline.
- The Workroom, where a person and agents work on a task together, and Runs, with approvals for anything an agent
  needs a person to allow.
- Routines that start an agent on a schedule, and limits on what agents may start on their own.

**Agents and permissions**
- Agents with their own instructions, rosters per project, and permissions that decide what each may do alone and
  what needs approval.
- Memory that belongs to a person: an agent saves a fact or a rule where it is working, and the person promotes or
  forgets it on one screen.
- One list of what agents can do, chosen in setup and on one AI page, including web search, with web tools asking
  first by default.
- Agents that find the tools they need by searching, so what they are sent stays small however many tools there are.
- Pictures for every agent, person, team and the organisation, drawn for them or cropped from an upload.
- Rules for shell commands that are judged as the shell runs them, and approvals that grant exactly the command
  shown.

**Library and skills**
- The Library, where skills and other assets are found, added, kept up to date and given to agents or places.
- Skills that agents follow in a conversation, that agents can propose, and a record of when one was used.
- A built-in editor for writing and reviewing a skill's files.

**Knowledge**
- Knowledge for the organisation, a place and a person, kept in sections of pages with history and Recently deleted,
  searched together and available to agents through the Knowledge tool.
- A platform guide built into HQ that agents can read.

**Workflows and secrets**
- Workflows that use a secret, so no agent ever holds one: proposed, checked, approved by a person and run by the
  platform.
- Secrets and variables screens, and GitHub connected through workflows, including a client's own GitHub
  organisation.

**Code work and files**
- Code work on branches: each task and code conversation has its own branch and working copy, with a merge into
  main, versions of main, and Restore.
- A workspace view of a branch and its files, and files that open in place, in a browser tab, or as a download,
  including previews of documents, images and PDFs.

**Host management and the Fleet Console**
- The Fleet Console, where fleet administrators install, upgrade, back up, move and look after the machines HQ and
  its sites run on.
- Backups and restore, upgrades, remote access and diagnostics for each machine, from the Fleet Console or the
  `agenthix` command.
- A host of its own for files (`agenthix install --files`, `agenthix hq files-address`), kept through upgrades, moves
  and a new address.

**Sites**
- Execution Sites, the machines where agents run, and the ability to add more of them, on other machines.
- A choice of AI providers, models and voice (Inworld among them, for language models as well as voice), set up in
  one step, and a billing and usage view.

### Changed

- Nothing yet; this is the first release.

### Deprecated

- Nothing yet; this is the first release.

### Removed

- Nothing yet; this is the first release.

### Fixed

- Nothing yet; this is the first release.

### Security

- Agents run in containers and cannot act outside them: every path, link, message and file that comes from a
  container is checked before anything outside it acts on it.
- Each agent's commands are contained by the Linux kernel's Landlock, so on Linux Agenthix needs kernel 6.12 or newer:
  installing, joining a machine and upgrading refuse on an older kernel, change nothing, and say how to get a newer
  one.
- A secret is used only by a workflow a person approved, and never reaches an agent.
- Files open only for a ticket that HQ signed, inside the place and at the version it names.
- Installing a skill or package is signed and verified, and install scripts in packages are blocked by default.
- HQ checks every message it receives from a site or machine before using it.
