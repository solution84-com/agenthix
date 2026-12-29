# syntax=docker/dockerfile:1
# Agent execution image: the two harnesses, Claude Code and OpenCode, the tools
# an agent's commands use (the tools stage, shared with the executor image), and the launcher every one of those commands runs
# through. No app server code, no secrets. Build context: the repository root.
#   docker build -t agenthix-agent -f site/docker/agent.Dockerfile .

# The command launcher (spec "Keeping the gate whole", item 3), linked
# statically so it needs nothing from the final image.
FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e AS launcher
RUN apk add --no-cache gcc musl-dev
WORKDIR /src
COPY site/docker/launcher/agenthix-contain.c site/docker/launcher/agenthix-start.c site/docker/launcher/secret-env.list ./
RUN awk '/^[[:space:]]*(#|$)/ { next } \
      $1 !~ /^[A-Za-z_][A-Za-z0-9_]*$/ { print "secret-env.list: bad name " $1 > "/dev/stderr"; exit 1 } \
      { printf "\"%s\",\n", $1 }' secret-env.list > secret_env.h \
 && gcc -O2 -static -Wall -Wextra -Werror -o agenthix-contain agenthix-contain.c \
 && gcc -O2 -static -Wall -Wextra -Werror -o agenthix-start agenthix-start.c

# Agenthix's OpenCode plugin, bundled into one file with the core modules it uses.
FROM node:24.23.0-alpine3.23@sha256:5628fc5dfc8988bba1d56977ef27a39c4d42e3f33f6cf59c207e19e1379c8b35 AS plugin
WORKDIR /repo/site/opencode-plugin
COPY site/opencode-plugin/package.json site/opencode-plugin/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY core/src /repo/core/src
COPY site/opencode-plugin/tsconfig.json ./
COPY site/opencode-plugin/src ./src
RUN npm run build

# >>> tools stage: identical in agent.Dockerfile and executor.Dockerfile (a test holds the two to each other)
# The tools every command uses, in the agent and in a workflow step alike, so what
# the agent can run a step can run. Shell and git tooling; ripgrep because OpenCode
# otherwise downloads it from GitHub at its first search, and no setting stops that.
# uid 1001 matches the app containers' so volume file ownership aligns.
FROM node:24.23.0-alpine3.23@sha256:5628fc5dfc8988bba1d56977ef27a39c4d42e3f33f6cf59c207e19e1379c8b35 AS tools
RUN apk add --no-cache bash git openssh-client curl ripgrep \
 && adduser -D -s /bin/bash -u 1001 appuser
# <<< tools stage

FROM tools

# Pinned: the Claude Code CLI to the version the site's Claude Agent SDK
# bundles (its manifest.json), OpenCode to the v1 line the design was verified
# on. A unit test holds both to the site's own record (agentImage.ts).
ARG CLAUDE_CODE_VERSION=2.1.141
ARG OPENCODE_VERSION=1.18.32

# Both harnesses. Every model provider Agenthix offers on OpenCode (OpenRouter,
# OpenAI, Google, Anthropic, an OpenAI-compatible endpoint) is compiled into
# OpenCode's binary, so the server, which runs with npm offline, never has one
# to install. npm installs OpenCode's binary for every libc of this platform;
# its bin/ holds a hard link to the one it chose, so the rest are removed, and
# the version check fails the build should that ever stop being true.
RUN npm install -g "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" "opencode-ai@${OPENCODE_VERSION}" \
 && rm -rf /usr/local/lib/node_modules/opencode-ai/node_modules \
 && test "$(opencode --version)" = "${OPENCODE_VERSION}" \
 && claude --version | grep -q "^${CLAUDE_CODE_VERSION} " \
 && npm cache clean --force

# The container holds no GitHub token: an agent shares its commits by running the
# approved push workflow. git asks this helper for a credential, which says so and
# tells git to stop (quit=1), so a plain `git push` fails with that message.
RUN git config --system credential.helper '!f() { [ "$1" = get ] || exit 0; echo "git cannot push from this container: it holds no GitHub token. To share your commits, run the push workflow (run_workflow with name push and your branch)." >&2; echo quit=1; }; f'

# Everything of Agenthix's own in the image, root-owned so nothing an agent
# runs can change it:
#   bin/agenthix-contain        the command launcher
#   bin/agenthix-start          what a pod's processes start through
#   bin/claude-shell-prefix     Claude Code's CLAUDE_CODE_SHELL_PREFIX
#   shell/bash                  OpenCode's `shell`
#   opencode/plugin/agenthix.js the OpenCode plugin
#   opencode/models.json        OpenCode's model catalogue, for OPENCODE_MODELS_PATH:
#                               the snapshot compiled into the pinned binary, so
#                               the catalogue cached in the writable home is never read
# and, ahead of the real /usr/bin/rg on the PATH, /usr/local/bin/rg, which runs
# it through the launcher: OpenCode's grep and glob, and Claude Code's Grep and
# Glob (USE_BUILTIN_RIPGREP=0), start `rg` from the PATH with the harness's own
# permissions and environment. Likewise /usr/local/bin/git, ahead of
# /usr/bin/git: both harnesses run `git` from the PATH in a project an agent
# can write, whose settings can name programs git runs; through the launcher
# those run with a command's reach, and a harness's git runs no hook or
# file-system monitor at all.
COPY --from=launcher --chmod=0755 /src/agenthix-contain /usr/local/lib/agenthix/bin/agenthix-contain
COPY --from=launcher --chmod=0755 /src/agenthix-start /usr/local/lib/agenthix/bin/agenthix-start
COPY --chmod=0755 site/docker/launcher/claude-shell-prefix /usr/local/lib/agenthix/bin/claude-shell-prefix
COPY --chmod=0755 site/docker/launcher/bash /usr/local/lib/agenthix/shell/bash
COPY --chmod=0755 site/docker/launcher/rg /usr/local/bin/rg
RUN test "$(command -v rg)" = /usr/local/bin/rg && test -x /usr/bin/rg
COPY --chmod=0755 site/docker/launcher/git /usr/local/bin/git
RUN test "$(command -v git)" = /usr/local/bin/git && test -x /usr/bin/git
COPY --from=plugin /repo/site/opencode-plugin/dist/agenthix.js /usr/local/lib/agenthix/opencode/plugin/agenthix.js
COPY site/docker/opencode/extract-models.mjs /tmp/extract-models.mjs
RUN node /tmp/extract-models.mjs /usr/local/lib/node_modules/opencode-ai/bin/opencode.exe /usr/local/lib/agenthix/opencode/models.json \
 && rm /tmp/extract-models.mjs \
 && chmod 0444 /usr/local/lib/agenthix/opencode/models.json /usr/local/lib/agenthix/opencode/plugin/agenthix.js \
 && chmod 0755 /usr/local/lib/agenthix/opencode /usr/local/lib/agenthix/opencode/plugin

# /home/appuser is the runner's harness home, bound whole from the site's disk
# at run time (ADR-0074): every runtime's private state (~/.claude/,
# ~/.claude.json, ~/.local/share/opencode/) lives there, beside storage,
# one folder per runner. The bind hides anything the image puts under it, so
# the image keeps nothing there — the site creates ~/.claude/ and seeds
# ~/.claude.json before the container starts.
#
# /home/agent is the agent's commands' own home: agenthix-contain sets HOME to
# it, since commands cannot reach the harness home. It lives and dies with the
# container.
RUN install -d -o appuser -g appuser -m 0700 /home/agent

USER appuser

# No ENTRYPOINT — the container runs `tail -f /dev/null` under docker's own
# init (`--init`), managed by AgentContainerManager
