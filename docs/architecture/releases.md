# Releases and the images they publish

Part of [Deploying Agenthix](deployment.md).

A version tag publishes the images: `v<major>.<minor>.<patch>` for a release, and `v<major>.<minor>.<patch>-alpha.<n>`
or `-rc.<n>` for a pre-release, while features still land or once they are done and being proved (`-beta.<n>` is accepted too,
ordered between them). **A release is a tag on a proved commit of its own release branch**, `release/v<version>`,
merged into `main` after it publishes ([ADR-0146](../adr/adr-0146-a-release-is-a-proven-build-given-a-name.md),
[ADR-0194](../adr/adr-0194-every-release-is-prepared-and-cut-on-its-own-release-branch.md);
[versioning.md](versioning.md#the-product-version), the `releasing` skill). Nothing is built at the tag, and no image
carries a version: the tag gives a name to images already built and proved.

**The release build** (`.github/workflows/release-build.yml`) builds and proves everything a release ships except
publishing it. It is started by hand for a commit of `main` or a release branch, or called by *Release*; never by a
push or a pull request. The same steps run on a dev machine as the **release rehearsal**,
`scripts/release/prove.sh`, for the dev machine's own architecture. The rehearsal first refuses to go on if the
Sigstore trust root that hq's image carries (`hq/assets/sigstore/`, which lets hq check package signatures offline) was
fetched more than 300 days ago; `npm run sigstore:refresh` in `hq/` fetches a new one, and the refreshed files are
committed before the release. The rehearsal itself changes no file.

1. Each image part's content key is computed (`scripts/images/keys.mjs`, over `scripts/images/parts.json`;
   [versioning.md](versioning.md#an-images-content-key)). For each part and architecture the registry is asked for
   `build-<key>-<arch>` with a build attestation on it, and an image that is there is reused. The rest is built on a
   runner of its own architecture, started and made to answer (`scripts/images/start-test.sh`), pushed by digest,
   tagged `build-<key>-<arch>` and attested (`cosign attest`, keyless, naming the part, architecture, key and commit).
   The run's page lists each part as reused or built.
2. The **candidate record** (the artifact `candidate`) holds the commit, its tree, and per part its key and two
   platform digests.
3. *Install test* (`install-test.yml`) installs the candidate's amd64 images by digest and walks through the product in
   a browser, so it proves the images the release ships. It runs twice: with the site's agents in a K3s cluster, as on
   Linux, and in Docker, as on a Mac, on a runner that Docker describes as a Mac's own virtual machine does
   (`scripts/install-test/dockers-own-machine.sh`). *Guide screenshots* captures the guide's screenshots and
   keeps them as the set the tag takes the release's screenshots from. When *Release* calls the release build, it has
   already captured them in the same run, before pinning the guide's pages, and the release build doesn't capture them
   again.
4. `@agenthix/core` is type-checked, built, checked and packed. `npm run check:package` installs the packed package
   into an empty project and loads every entry point with plain Node and TypeScript's Node module rules, as a project
   outside this repository will. Core is written with full `.js` import paths (`NodeNext`), since Node does not fill
   them in as a bundler does; Checks runs the same check on every change.

**Release** (`.github/workflows/release.yml`) is how a release is made: one run, started by hand with the version on
its release branch. It checks the commit and the version, captures the guide's screenshots and pins
them to the tag (committing and pushing the edit when there is one), runs the release build for that commit as a
workflow it calls, runs host's and the site's container suites against the candidate's images
(`.github/workflows/container-tests.yml`, failing on a test skipped as on one failed), which prove what agents in
Docker can't reach, then creates the tag and starts *Publish release* at it. A dry run on any branch does all of it but
push, tag and publish. The steps are the [`releasing`](../../.agents/skills/releasing/SKILL.md) skill's.

**The tag** runs *Publish release*, `.github/workflows/publish-images.yml`, which builds nothing and only publishes, in
one order. Release starts it at the tag, since a tag a workflow pushes starts no workflow; a tag pushed by hand starts it
too, and it refuses to run anywhere but at a tag:

1. the tagged commit's *All checks passed* must have passed, and so must the latest release build for it: the one a
   Release run from `main` or a release branch called, or one started by hand from either (it waits while either
   runs); a push proves nothing;
2. **promotion, after a check of origin:** each part's content key is recomputed at the tagged commit and must equal the
   candidate's, and each platform digest must carry the release build's attestation for that part, architecture and
   key (`scripts/release/verify-candidate.mjs`). A digest built from other content is never promoted, whoever pushed
   it;
3. per part, one multi-platform index over the two digests, annotated with the version and the commit, tagged
   `:<version>`, signed (keyless) and its signature checked as a host service will check it. Each release signs its own
   index, so a reused image is signed again for the new version;
4. then the core package is given the version and published;
5. then the release page, with the **release record** attached (`release.json`, `scripts/release/record.mjs`): the
   version, commit and tree, per part its key, index digest and platform digests, core's name, version and integrity,
   and the Postgres image the host service pins. It is a record for people and for rebuilding a release; a host service
   finds a version by its tag and its signature, and does not read it. Beside it are **the guide's screenshots this
   release carries**: exactly those whose links in the guide's pages and the README, at the tagged commit, name the tag,
   taken from the set the release build's run for the commit kept; a screenshot the set lacks fails the run in its first step,
   before anything is published. Which links name the upcoming tag is decided before the release is proved, by the pin
   step ([the guide's README](../guide/README.md#releasing-the-screenshots)).

**Cleanup.** The weekly *Registry cleanup* workflow deletes untagged images and `build-…` tags older than 90 days, only
when no release record names them (`scripts/release/cleanup.mjs`); a release's version tag is never deleted, and an
image whose tags changed after the list was made is left alone. The workflow needs the **Admin** role on each image's
package (the package's settings, *Manage Actions access*), which a package first pushed from a person's machine does
not give it; without the role, the registry answers a deletion with *Package not found*. The
repository's tag ruleset stops `v*` tags being moved or deleted, with the repository admin's bypass kept for a publish
that failed part-way.

**If anything fails after the tag is made**, the tag and whatever that attempt published (images, the core
package, the release page with its screenshots) are deleted, the fix is made, and Release runs again for the same version;
with nothing built at the tag, a retry promotes the same digests. A version that published is never published again:
a fix takes a new version number.

A host service takes a pre-release as published, and expects the signer to be that workflow run for that version's
own tag. Every check of a version — the workflow, core's `PUBLISHED_VERSION` and the host service's own forms — takes
the same forms, and a host test holds them together.

**While the image packages are private,** a machine needs a credential to pull them, and only a staging machine
has one. Put `REGISTRY_USERNAME` and `REGISTRY_TOKEN` in the host service's start-up settings
(`--env-file /etc/agenthix/host.env` on its `docker run`); the token needs read access to the packages and nothing
else. When both are set the host service writes a Docker client configuration of its own in its state folder,
readable by its owner only (never the machine's `~/.docker`), and uses it for the image pull, the signature check
and its own reading of the published versions, so a staging machine is offered upgrades too. The credential is never logged, never sent to hq, a site or an agent, and is dropped from the environment of
every command the host service starts. Without both, the host service pulls anonymously, as it always has.

**A machine Agenthix Cloud runs** has three more start-up settings, written by Cloud when it creates the machine:
`CLOUD_URL` (the controller's address, https), `CLOUD_MACHINE_ID`, and
`CLOUD_ENROLMENT_CODE_FILE`, the path, as the host service's container sees it, of a file holding a one-time
code: owned by root, mode 0600, at most an hour old. The folder holding it is mounted writable, because the host
service deletes the file once the code is spent. With these the host service enrols with Cloud's controller over a
link of its own, and refuses a Fleet Console: a machine has one controller. Without `CLOUD_URL` nothing of
this runs. A code that is spent is recorded and never reused even if the file cannot be deleted, and `agenthix status`
says why a machine set up for Cloud is not enrolled yet.

**hq's connection to Cloud** is separate and needs no setting: hq reads `CLOUD_URL` from its own environment
and uses Cloud's address when it is not set ([cloud-connection.md](cloud-connection.md)).

**At the first release** the image packages are made public and the credential is revoked; no machine then needs
either setting, and they can be taken out of the start-up settings.
