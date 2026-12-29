---
name: housekeeping
description: "Audit and clean up what work leaves behind: worktrees, local and remote branches, stashes, stale PRs, scratch notes, orphaned processes and disk caches. Audits first without deleting anything, then removes only what the run's mode allows. Use for /housekeeping, \"clean up my branches\", \"prune worktrees\", \"free up space\", or a scheduled cleanup run."
disable-model-invocation: true
---

# Housekeeping

Audit, decide, prune, confirm. Two scripts do the audit, and neither deletes anything without being told to. `scripts/clean-worktrees.mjs` owns worktrees. `scripts/audit.sh` covers everything else and fetches the base ref. This skill decides what goes. Each script's `--help` lists its flags.

`clean-worktrees.mjs` sorts each linked worktree into `remove`, `flag` or `keep`, with a reason. It marks `remove` only for a clean, idle worktree whose every commit is on an open or merged PR, and it keeps the branch of an open one. It flags a worktree whose PR closed unmerged or that has no PR. The user always decides those.

This skill deletes user state with no code review to catch a slip, so its gates are the review.

## Modes

The mode sets what a run removes without asking. A run started by {{loop_command}}, a schedule, or go-mode's Autonomous run playbook is **autonomous**. Every other run is **user-invoked**.

| Area | Audit rows | Autonomous run removes | User-invoked run removes |
|---|---|---|---|
| Worktrees | `clean-worktrees.mjs` | its `remove` rows, and the local branch of a merged one | `remove`, `flag` and `keep` rows the user picks |
| Local branches | `branches`, `local` | `safe` rows, which are branches whose PR merged | rows the user picks |
| Remote branches | `branches`, `origin` | nothing | rows the user picks |
| Stashes | `stashes` | nothing | rows the user picks |
| PRs | `prs` | nothing | rows the user picks |
| Scratch | `scratch` | nothing | rows the user picks |
| Processes | `processes` | nothing | rows the user picks |
| Package caches | `disk`, `cache` | nothing | rows the user picks |
| Xcode and simulators | `disk`, `xcode` and `simulator` | nothing | rows the user picks |

Every row an autonomous run keeps or flags goes to the report.

## Steps

1. **Audit.** Record `df -h /`. Run `node scripts/clean-worktrees.mjs --json <repo-path>...` for worktrees. It also lists old Claude temp folders under `temp`. Run `scripts/audit.sh [--<section>...] [-b <pr-base-ref>] [repo-path]` for the other areas, in the background, since the disk sizes are slow. Pass `-b origin/<branch>` when PRs merge into a branch other than the remote's default. Name sections to audit only some areas. Done when every requested table has printed and you have read every stderr warning and `errors` entry.
2. **Decide.** Sort every row into the remove set or the keep set, each kept row with a one-line reason.
   - **Autonomous:** take exactly the rows the Modes table allows. Ask nothing.
   - **User-invoked:**
     1. Ask which sessions and worktrees are in use. That set is final over any outcome or bucket, since no check sees an idle chat that will come back to its worktree. A session in use spawns arena and repro trees into sibling worktrees through background subagents, and those are in use even when the user never names them.
     2. For any row you doubt, fan subagents out to read the chat transcripts under `{{transcripts_dir}}` for that worktree's path and report whether the chat is ongoing. {{transcript_format}} Fan them out per the **guard-the-context-window** principle skill. Set each subagent's model and effort per the Subagents section of the **go-mode** skill ([`../go-mode/SKILL.md`](../go-mode/SKILL.md)).
     3. Show one table per area, plus the kept rows of the newest autonomous entry in the report if the repo has one, and ask which buckets or rows to remove. A worktree with uncommitted or hidden files holds work with no other copy, so show its diff and untracked files and get a decision on it alone. Ignored files are not in git and `--force` deletes them, so name them too. A `temp` row that lists `worktrees`, or has `checked` false, is never deleted.
3. **Prune.** Run the command for each row in the remove set. Before each command that deletes a branch or a stash, append its restore line to the report under a heading with today's date and the mode, in both modes. Done when every command has run and you have read each failure.
   - **Worktree:** for `remove` rows, run `node scripts/clean-worktrees.mjs --delete <repo-path>...`. A user-invoked run that drops any of them passes one `--only <path>` per chosen row. The script logs restore commands to `clean-worktrees.log` in the git common dir before each removal, so copy them into the report. For a `flag` or `keep` row the user picks, record `git worktree add <path> <branch>`, then run `git worktree remove --force <path>`. On Windows that command follows a junction and deletes its target, so first remove each link inside the worktree with `cmd //c rmdir <link>`.
   - **Temp folder:** `rm -rf <path>`, only for a row the user picks.
   - **Local branch, or a scratch `wip-commit` row:** record `git branch <branch> <sha>`, with the sha from `git rev-parse <branch>`, then `git branch -D <branch>`. It takes `-D` because a squash-merged branch is not an ancestor of the base.
   - **Remote branch:** record `git push origin <sha>:refs/heads/<branch>`, with the sha from `git ls-remote origin <branch>`, then `git push origin --delete <branch>`.
   - **Stash:** record `git stash store <sha>`, with the sha from `git rev-parse stash@{N}`, then `git stash drop stash@{N}`, highest `N` first, since a drop renumbers the stashes after it.
   - **PR:** `gh pr close <number>`.
   - **Resume note:** `rm <path>`.
   - **Process:** `kill <pid>`. Use `kill -9` only on a process still alive after that.
   - **Package cache:** from `$HOME`, so no repo's own cache is cleaned, run `pnpm store prune`, `npm cache verify`, `yarn cache clean`, `rm -rf "$(brew --cache)"` or `uv cache prune`. Use `brew --cache`, not `brew cleanup`, since `brew cleanup` also uninstalls old formula versions. A user-invoked run clears only caches the user picks.
   - **Simulators and Xcode:** `xcrun simctl --set testing delete all` for test clones, `xcrun simctl delete unavailable`, and `xcrun simctl runtime list` then `xcrun simctl runtime delete <id>` for old runtimes. `rm -rf` a `DerivedData` or `iOS DeviceSupport` folder.
4. **Confirm.** Rerun both audits on the same areas and record `df -h /` again. Done when every removed row is gone and every kept row is still there.
5. **Report.** The report is `$(git rev-parse --git-common-dir)/housekeeping-report.md`. Each run appends to the entry it started in step 3, so earlier restore lines stay. An autonomous run's entry also holds `df -h /` before and after, each removed row, and each kept row with its reason.

**Reply:** `df -h /` before and after with the space reclaimed, the rows removed in each area, a one-line reason for each row kept (in use by which chat, uncommitted work, or report only), and the report path.
