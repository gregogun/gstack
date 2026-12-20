# gstack

gstack is a personal fork of [pstack](https://github.com/cursor/plugins/tree/182f2ce414e83224915c190d2f63239c1608d0a5/pstack), a set of agent skills for rigorous engineering work. This fork removes pstack's dependence on Cursor so the skills can run in any agent harness. Claude Code is the first supported harness.

Start each chat in a mode. [`/chat-mode`](skills/chat-mode/SKILL.md) only talks. [`/lite-mode`](skills/lite-mode/SKILL.md) tries an idea or makes a quick fix. [`/go-mode`](skills/go-mode/SKILL.md) picks a playbook for the task and runs the other skills when the steps need them. Ask [`/go-help`](skills/go-help/SKILL.md) when you are not sure which skill fits.

## Skills

- [`go-mode`](skills/go-mode/SKILL.md): the entry point for any non-trivial task. Routes the task to a playbook.
  - [Flaky test](skills/go-mode/playbooks/flaky-test.md): reruns a flaky test ten times, classifies the flake from its trace, and fixes or quarantines it without raising retries.
- [`lite-mode`](skills/lite-mode/SKILL.md): does a quick experiment or a small fix directly, with one real check.
- [`chat-mode`](skills/chat-mode/SKILL.md): talks things through and changes nothing. In Claude Code a hook blocks tool calls that can change something.
- [`go-help`](skills/go-help/SKILL.md): finds the skill, playbook or principle for a task.
- [`setup-gstack`](skills/setup-gstack/SKILL.md): picks the model and effort for each role.
- [`doctor`](skills/doctor/SKILL.md): finds skills that clash with gstack's names, a stale build, and model config errors.
- [`in-your-own-words`](skills/in-your-own-words/SKILL.md): plays back the goal and the problem before work starts.
- [`sharpen`](skills/sharpen/SKILL.md): aims a task higher without overspecifying it.
- [`grilling`](skills/grilling/SKILL.md): interviews you about an idea until the product decisions are settled.
- [`to-spec`](skills/to-spec/SKILL.md): turns a settled conversation into a short feature spec.
- [`grilling-v2`](skills/grilling-v2/SKILL.md) and [`to-spec-v2`](skills/to-spec-v2/SKILL.md): trial versions that run beside `grilling` and `to-spec`. They ask one question at a time about one thing, park the other threads in a session file, and spec only the first version with the tests that name a bug.
- [`to-tickets`](skills/to-tickets/SKILL.md): splits a spec into labeled vertical-slice tickets.
- [`how`](skills/how/SKILL.md): explains how a subsystem works.
- [`why`](skills/why/SKILL.md): finds out why code is shaped the way it is.
- [`research`](skills/research/SKILL.md): researches a question across the web, papers, docs and code, and turns it into cited findings for an idea, a design decision or a skill change.
- [`teach`](skills/teach/SKILL.md): runs `how` and `why` and gives one plain explanation.
- [`go-deeper`](skills/go-deeper/SKILL.md): picks the two or three general ideas behind a piece of work and points to verified places to learn each one, tied back to where it shows up in the code.
- [`recall`](skills/recall/SKILL.md): rebuilds recent context on a topic from chat history.
- [`ketchup`](skills/ketchup/SKILL.md): summarizes what changed in this chat since the last message.
- [`blast-radius`](skills/blast-radius/SKILL.md): finds what a small diff could break outside itself.
- [`architect`](skills/architect/SKILL.md): settles types and module shape before code that crosses a function boundary.
- [`arena`](skills/arena/SKILL.md): runs several attempts at one brief and merges the best parts.
- [`swarm`](skills/swarm/SKILL.md): runs parallel workers over slices or races and returns one report.
- [`interrogate`](skills/interrogate/SKILL.md): has different models review a diff, try to break it, and check it against the spec.
- [`diagnosing-bugs`](skills/diagnosing-bugs/SKILL.md): finds the root cause of a reproducible bug without fixing it.
- [`dossier`](skills/dossier/SKILL.md): turns a failed Playwright run into one Markdown file per failure, with the trace and a command that reruns that test alone.
- [`prototype`](skills/prototype/SKILL.md): builds a throwaway sketch to settle a design or behavior question.
- [`teardown`](skills/teardown/SKILL.md): draws an exploded view or technical illustration of an object or mechanism, with an offline viewer and SVG, PNG and PDF export.
- [`explain-diff`](skills/explain-diff/SKILL.md): explains a PR, branch or diff as one interactive HTML page for a reader new to the codebase, with a short version, background, intuition, a grouped code walkthrough and a five-question quiz.
- [`explain-run`](skills/explain-run/SKILL.md): explains a throwaway agent run with no diff, such as a spike or tool evaluation, as one HTML page with a verdict per assumption backed by real output.
- [`explain-ui`](skills/explain-ui/SKILL.md): explains how a visible effect or a whole site's frontend was built, from a live page or a screenshot.
- [`motion`](skills/motion/SKILL.md): builds, finds, removes and speeds up web UI motion against exact easing, duration and spring values.
- [`break`](skills/break/SKILL.md): stress-tests one component or screen with hostile data, every reachable state and hostile environments, then reports what visibly broke before fixing anything.
- [`ui-review`](skills/ui-review/SKILL.md): reviews a change, screen or repo against a written UI standard and returns a Block or Approve verdict.
- [`tdd`](skills/tdd/SKILL.md): fixes a bug test-first when a cheap local test exists.
- [`typescript-best-practices`](skills/typescript-best-practices/SKILL.md): TypeScript rules for `.ts` and `.tsx` work.
- [`deslop`](skills/deslop/SKILL.md): removes AI-generated code slop from a diff before commit.
- [`no-comments`](skills/no-comments/SKILL.md): strips comments before review.
- [`unslop`](skills/unslop/SKILL.md): removes AI tells from prose.
- [`technical-writing`](skills/technical-writing/SKILL.md): a standard for docs, READMEs, PR descriptions and commit messages.
- [`writing-for-agents`](skills/writing-for-agents/SKILL.md): writes skills, prompts and `AGENTS.md` files that agents follow the same way every run.
- [`bro`](skills/bro/SKILL.md): restates the last reply in plain words.
- [`harvest`](skills/harvest/SKILL.md): saves moments worth writing about from your transcripts as notes in a writing inbox.
- [`editor`](skills/editor/SKILL.md): edits your writing: finds the point, interviews you, and suggests edits in your voice.
- [`control-cli`](skills/control-cli/SKILL.md): drives and inspects a CLI or TUI through a local harness.
- [`control-ui`](skills/control-ui/SKILL.md): picks Playwright to drive a web UI, the `chrome-devtools` CLI to debug it, and a local CDP harness for Electron and IDEs.
- [`create-verification-skill`](skills/create-verification-skill/SKILL.md): generates a project-local skill that proves app behavior.
- [`maintain-verification-skill`](skills/maintain-verification-skill/SKILL.md): brings a verification skill back in line with the app.
- [`benchmark-checklist`](skills/benchmark-checklist/SKILL.md): vets a measured number before you report or act on it.
- [`figure-it-out`](skills/figure-it-out/SKILL.md): designs a rigorous run when no playbook fits.
- [`show-me-your-work`](skills/show-me-your-work/SKILL.md): keeps a decision log you can review later.
- [`housekeeping`](skills/housekeeping/SKILL.md): audits and cleans up worktrees, branches, stashes, stale PRs, scratch and disk caches.
- [`report`](skills/report/SKILL.md): sends a short status report to your phone through Telegram, or prints it. It also schedules a daily unattended run that reports when it ends.
- [`automate-me`](skills/automate-me/SKILL.md): drafts a personal `-mode` skill from your own history.
- [`upstream-review`](skills/upstream-review/SKILL.md): reports what changed in upstream pstack since the last review and which changes fit gstack, with the token cost of each. It changes no code.
- [`reflect`](skills/reflect/SKILL.md): turns what a finished task taught into skill edits.
- [`correct`](skills/correct/SKILL.md): stops agents from repeating the same mistakes in a repo.
- [`loop-audit`](skills/loop-audit/SKILL.md): lists a project's eight feedback loops with a command or a proposal for each, and builds the fix for the weakest one.
- [`guard`](skills/guard/SKILL.md): installs a pre-tool hook in a project that stops agents from editing the primary checkout on the default branch, running git commands that destroy work, or skipping git hooks.
- Project overlay: a `.gstack/` folder in a project, or in an enabled plugin, adds that domain's principles, playbooks and triggers to `go-mode`. It can add rules or make gstack's stricter, never weaker. See the Project overlay section of [`go-mode`](skills/go-mode/SKILL.md).
- `principle-*`: 25 one-rule skills that `go-mode` indexes and cites, such as [`principle-prove-it-works`](skills/principle-prove-it-works/SKILL.md) and [`principle-test-where-the-bug-lives`](skills/principle-test-where-the-bug-lives/SKILL.md), which picks the layer to test a change at.

## Install

Each harness renders its own copy of the skills with `node scripts/build.mjs <harness>`. For Claude Code, see `harnesses/claude-code/README.md` in the gstack source repo.

## Upstream

This repo is a snapshot fork of pstack from [cursor/plugins at commit `182f2ce`](https://github.com/cursor/plugins/tree/182f2ce414e83224915c190d2f63239c1608d0a5/pstack) (2026-10-16), copied without upstream history. Staying in sync with upstream is not a goal. [`/upstream-review`](skills/upstream-review/SKILL.md) reports what upstream changed so you can pick what to take.

The `deslop`, `control-cli` and `control-ui` skills come from the `cursor-team-kit` plugin in [cursor/plugins at the same commit](https://github.com/cursor/plugins/tree/182f2ce414e83224915c190d2f63239c1608d0a5/cursor-team-kit/skills).

The `ui-review` skill is adapted from Jakub Krehel's skills in [jakubkrehel/skills at `592aedc`](https://github.com/jakubkrehel/skills/tree/592aedc44d7d5b3e29740984252902f3e5402a1c/skills).

The `break` skill is adapted from Jakub Krehel's skills in [jakubkrehel/skills at `592aedc`](https://github.com/jakubkrehel/skills/tree/592aedc44d7d5b3e29740984252902f3e5402a1c/skills) and Emil Kowalski's skills in [emilkowalski/skills at `a81dbca`](https://github.com/emilkowalski/skills/tree/a81dbca07f2217b7103e510c0f13f8d5b017afc9/skills).

The `motion` skill is adapted from Emil Kowalski's skills in [emilkowalski/skills at `a81dbca`](https://github.com/emilkowalski/skills/tree/a81dbca07f2217b7103e510c0f13f8d5b017afc9/skills).

The `explain-ui` skill is adapted from Jakub Krehel's skills in [jakubkrehel/skills at `592aedc`](https://github.com/jakubkrehel/skills/tree/592aedc44d7d5b3e29740984252902f3e5402a1c/skills).

The `explain-diff` and `explain-run` skills are adapted from Geoffrey Litt's [explain-diff-html gist](https://gist.github.com/geoffreylitt/a29df1b5f9865506e8952488eac3d524).

The `teardown` skill is vendored from Jakub Krehel's skills in [jakubkrehel/skills at `592aedc`](https://github.com/jakubkrehel/skills/tree/592aedc44d7d5b3e29740984252902f3e5402a1c/skills).

## License

MIT. See [LICENSE](LICENSE). The `deslop`, `control-cli` and `control-ui` skills are MIT, Copyright (c) 2026 Cursor, under the [cursor-team-kit license](https://github.com/cursor/plugins/blob/182f2ce414e83224915c190d2f63239c1608d0a5/cursor-team-kit/LICENSE).

The `ui-review` skill is MIT, Copyright (c) 2026 Jakub Krehel. See [its LICENSE](skills/ui-review/LICENSE).

The `break` skill is MIT, Copyright (c) 2026 Jakub Krehel, Copyright (c) 2026 Emil Kowalski. See [its LICENSE](skills/break/LICENSE).

The `motion` skill is MIT, Copyright (c) 2026 Emil Kowalski. See [its LICENSE](skills/motion/LICENSE).

The `explain-ui` skill is MIT, Copyright (c) 2026 Jakub Krehel. See [its LICENSE](skills/explain-ui/LICENSE).

The `teardown` skill is MIT, Copyright (c) 2026 Jakub Krehel. See [its LICENSE](skills/teardown/LICENSE).
