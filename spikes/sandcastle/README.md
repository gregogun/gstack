# Spike: scheduled jobs through Sandcastle on Windows (#65)

Run on 2026-10-30. Windows 11, Docker Desktop 4.97.0 (engine 29.9.2, WSL2 backend), Node 24.12, `@ai-hero/sandcastle` 0.12.0, Claude Code 2.1.314 on host and in the image, model `claude-sonnet-5-5`.

All 7 checks pass from Windows, in both Git Bash and PowerShell. None needed the WSL Ubuntu fallback. Check 3 needs a workaround for a Sandcastle bug.

## Results

| # | Check | Result | Notes |
|---|-------|--------|-------|
| 1 | Sandcastle runs on Windows | Pass | `npx tsx .sandcastle/main.ts trivial` returns a `RunResult` (`iterations, completionSignal, stdout, commits, branch, preservedWorktreePath, logFilePath, resume, fork`). |
| 2 | Subscription is used | Pass | The stream-json `init` event has `"apiKeySource":"none"`, and a `rate_limit_event` reports the `five_hour` / `seven_day` subscription windows. `ANTHROPIC_API_KEY` is set nowhere. |
| 3 | gstack skills load in the container | Pass, with a workaround | The plugin installs at image build time, and `gstack:*` shows in the init event's `skills`. But `/gstack:report` does not expand under Sandcastle's command. See [Slash commands](#slash-commands-need-a-workaround). |
| 4 | Report as structured output | Pass | `Output.object({ tag: "report", schema })` with `maxIterations: 1` returns a validated report. Piped to `report.mjs --adapter stdout`, it renders. With the default `telegram` adapter it exits 3 (`set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID`), because no bot is configured yet. |
| 5 | Telegram token stays out | Pass | With fake `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID` in the host env, the container env is only `CLAUDE_CODE_OAUTH_TOKEN HOME HOSTNAME NODE_VERSION PATH PWD YARN_VERSION`. The source agrees: `resolveEnv` forwards only keys named in `.sandcastle/.env`, falling back to `process.env` per key. |
| 6a | Abort through `signal` | Pass | `run()` rejects with the abort reason. No container or worktree is left, but the temp `sandcastle/<timestamp>` branch is. |
| 6b | Hard kill from outside | **Fail** | `taskkill /PID <node> /T /F`, which is what `schedule.mjs` does on timeout, leaves the container running, the worktree under `.sandcastle/worktrees/`, and its branch. Sandcastle removes the container only from a shutdown handler, and a forced kill skips it. |
| 7 | Branch strategy | Pass | `branchStrategy: { type: "branch", branch: "gstack/spike-job" }` puts the agent's commit on that branch. The checked-out `main` and its tree are unchanged, and the worktree and container are removed. The commit carries the host git identity. |

## Findings for the runner rewrite

### Slash commands need a workaround

Sandcastle's `claudeCode` runs `claude --print --verbose ... --output-format stream-json --model <m> -p -` with the prompt on stdin. When `--print` and a trailing `-p -` are both present, Claude Code prepends `-\n` to the stdin prompt. The captured session shows content `"-\n/gstack:report..."`, so the slash command never expands. Either flag alone works. `main.ts` wraps the provider and strips the trailing ` -p -`. Report this upstream.

### Time out in-process, never by external kill

From 6a and 6b: the runner must enforce the timeout with `AbortController` inside the Sandcastle script, not with `taskkill /F` from `schedule.mjs`. As a backstop for crashes, the runner should sweep containers whose name starts with `sandcastle-`, plus stale `.sandcastle/worktrees/*` and `sandcastle/*` branches, before each run.

### Never use the `head` branch strategy

`head` is the default for `docker()`. It bind-mounts the host repo, so the agent can read `.sandcastle/.env`. `merge-to-head` and `branch` mount a git worktree that holds tracked files only. The OAuth token is in the container env either way, because `claude` needs it, so the agent can always read it. It is a subscription token you can revoke, and nothing else is exposed.

### CRLF churn on Windows clones

With global `core.autocrlf=true`, files on the host have CRLF. The container's git doesn't normalize them, so it reports them as modified on a clean tree. The agent noticed this and mentioned it in its report. An agent that runs `git add -A` would commit line-ending changes. Fix it with a `.gitattributes` (`* text=auto eol=lf`) in the target repo, or `git config core.autocrlf input` in the image. Related: #21.

### Other

- Sandcastle doesn't echo the output of `sandbox.onSandboxReady` hooks. Check 5 uses a host hook (`env-keys.mjs`) that runs `docker exec env` and writes only the key names.
- Claude Code in the container blocks a standalone `sleep 600`. The hang test hangs in a sandbox hook instead.
- `captureSessions` defaults to true and copies each session JSONL to the host `~/.claude/projects/<encoded repo>/`.
- Host hooks run fine on Windows when given a `node "<abs path with forward slashes>"` command.
- The plugin installs from a directory marketplace (`/home/agent/gstack`, which holds the root `marketplace.json` plus `dist/claude-code`). The host `~/.claude` is not mounted.

## Files

Copy these into `<project>/.sandcastle/` after `npx @ai-hero/sandcastle init --agent claude-code --sandbox docker --template blank`.

- `main.ts`: the harness. Run `npx tsx .sandcastle/main.ts <trivial|skill|report|env|abort|hang|branch>`. `SPIKE_MODEL` overrides the model, and `GSTACK_DIR` points at the gstack repo (default `../gstack`).
- `Dockerfile`: the init template plus the gstack plugin install.
- `sync-gstack.mjs`: stages the built plugin into the build context. Run `npm run build` in gstack, then `node .sandcastle/sync-gstack.mjs`, then `npx sandcastle docker build-image`.
- `env-keys.mjs`: the host hook for check 5.
- `sandcastle.gitignore`: save it as `.sandcastle/.gitignore`. It ignores `.env`, `logs/`, `worktrees/` and `gstack/`.
- `.env.example`: put the `claude setup-token` output in `.sandcastle/.env` as `CLAUDE_CODE_OAUTH_TOKEN`.
