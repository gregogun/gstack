# The ideas behind gstack

gstack started on 2026-10-17 as a snapshot fork of [pstack](https://github.com/cursor/plugins/tree/182f2ce414e83224915c190d2f63239c1608d0a5/pstack), a set of agent skills for rigorous engineering work. The first day removed pstack's dependence on Cursor. The weeks after that changed what the skills are for. This page explains the ideas that came out of that work, one section each, with the pull request where each one landed.

The short version is one claim. An agent's engineering discipline should live in files that are versioned, routed, checked, and extended per project, the same way the code it writes does. An instruction to be careful has nothing that detects when the agent ignores it. A step the agent must copy into its todo list, or a rule that a script checks, does. The worktree trigger, the `guard` hook, `doctor`, and `next-ticket` each replaced a written instruction with one of these.

## A mode chosen before the chat starts

gstack asks you to start each chat in one of three modes. `chat-mode` only talks. `lite-mode` tries an idea or makes a small fix with one real check. `go-mode` routes the task to a playbook and runs the other skills when the steps need them.

The modes exist because the right amount of process depends on the task, and the agent is bad at guessing it. A question about how a module works does not need a separate worktree, a review, and a PR. A schema migration needs all three. Choosing up front costs you one word and removes a whole class of wrong guesses.

`chat-mode` is enforced, not requested. In Claude Code a hook (`skills/chat-mode/scripts/mode-guard.mjs`) denies any tool call that can change something. An instruction that says "don't edit files" fails the first time the agent decides an edit would help. A denied tool call does not.

## Playbook steps copied word for word

`go-mode` matches each task to a playbook, such as Bug fix, Feature, Refactoring, Perf issue, Flaky test, Investigation, and fifteen others. The agent copies the matched playbook's steps into its todo list word for word, before any steps of its own. A step it chooses to skip stays in the list with a one-line reason.

Copying the steps verbatim sounds bureaucratic. It is the cheapest way to make a skipped step visible. An agent that paraphrases a playbook can drop a step without leaving a trace. An agent that writes `skip: no UI in this change` next to the UI check has made a claim a reviewer can disagree with.

When no playbook fits, `figure-it-out` designs one for the task. A big or cross-cutting job routes there even when a narrower playbook would fit, because a migration across many call sites needs its own plan.

## Principles as one-rule skills, cited only after reading

gstack has 25 principles, such as **Prove It Works**, **Fix Root Causes**, and **Subtract Before You Add**. Each one is its own skill with a single rule and a line that says when it applies. `go-mode` holds only the index.

The rule that makes this work is in the reply. The agent names each principle that shaped a decision and the choice it changed. It may cite only principles whose file it read in that session. The citation rule turns a vague "I followed best practices" into a claim you can check. If the reply cites **Test Where the Bug Lives**, the transcript shows the read, and the reply says which test layer the principle moved the agent to.

Separate files also keep the context small. An agent fixing a flaky test reads only the principles whose "when it applies" line matches, such as **Fix Root Causes**.

## Overlays that add rules but never remove them

A general skill pack cannot know every domain's traps. Map work for FiveM (a GTA V server modding platform) has failure modes that no web project shares. Before overlays, a project could only describe its traps in `AGENTS.md`. `go-mode` never routed to them, cited them, or checked them.

An overlay is a `.gstack/` folder with an `INDEX.md` ([#80](https://github.com/gregogun/gstack/pull/80)). It adds principles, playbooks, and triggers to `go-mode`. A trigger is a "situation → action" rule that `go-mode` always follows.

The design choice that matters is the one-way limit. An overlay can add a rule, or make a gstack rule stricter with a `Tightens` line. It cannot weaken a rule, skip a required playbook step, widen what the agent may do without asking, or reach past the task. An entry that tries is a finding. The agent reports it and follows the gstack rule. `doctor`, gstack's install checker, checks the overlay's structure, such as missing files, paths that leave `.gstack/`, and names that clash with bundled ones.

The limit is a rule the agent follows, not one a script enforces. By this page's own standard that is the weaker kind of rule, and it is the next thing worth turning into a check. Until then, read an overlay from a source you don't trust before you enable it.

The evidence came from an eval. Two agents planned the same FiveM task, one with the project's overlay and one without. Only the agent with the overlay routed to the project's playbook and cited the project's principle after reading it. It also planned the full server restart the domain needs before a test in the game.

Two later changes made overlays work across a whole domain ([#83](https://github.com/gregogun/gstack/pull/83), [#84](https://github.com/gregogun/gstack/pull/84)). A plugin can ship an overlay, so one gamedev plugin carries its rules into every repo that enables it. A project playbook can also close with an in-game check or a handoff report in place of a PR. That gives asset work outside git the same closing step that code gets.

## Questions only for what no experiment can answer

Agents ask too many questions, and most of them have answers the agent could find itself. Before asking "which approach should I use?", the agent sorts the question. Some answers are facts it could observe by running something, such as behavior, timing, layout, or whether an eval tells two options apart. Those questions are not the person's to answer. The agent builds a throwaway prototype and lets the result decide.

The person still gets the questions that are theirs. A product call or a matter of taste goes to them. The difference is that their attention goes to decisions only they can make, and every other decision arrives with evidence attached.

## Tokens treated as a cost

Some gstack workflows are expensive. `arena` runs several attempts at one brief and merges the best parts. `interrogate` has different models review a diff and try to break it. `architect` explores designs in parallel. Each one spawns several subagents across models.

These heavy workflows run only when the person or the task description asks for one. When nothing says how big the job is, the agent proposes a size in one line and waits: "This looks like a small PR on the fast code model. Sound good?" This is the one exception to the principle **Never Block on the Human**, because spent tokens do not come back.

Model choice works the same way. Every subagent runs under a named role, such as `bug-fix`, `code reviewer`, or `hardest tasks`, and a config file maps each role to a model and an effort. A role marked "Can drop" may run one effort step lower for a small, well-specified job, and the agent says so in one line.

The roles replaced pstack's hard-coded model names. Because the skills name no model, they can run in any agent harness. `node scripts/build.mjs <harness>` renders a copy of the skills for one harness, and Claude Code is the first.

## Repeated instructions turned into checks

When the same instruction has to be written twice, gstack turns it into something that runs. The principle is **Encode Lessons in Structure**.

- Agents kept editing the primary checkout on the default branch. A trigger now starts every task that edits a repo in a fresh worktree ([#72](https://github.com/gregogun/gstack/pull/72)). The `guard` skill installs a hook that denies the edit when an agent forgets ([#73](https://github.com/gregogun/gstack/pull/73)).
- Overlays have structural rules that are easy to break by hand. `doctor` checks them for missing files, escaping paths, clashing names, and triggers with no arrow.
- Agents picked the next ticket in the tracker's default order. A `next-ticket` script now ranks the unblocked tickets by priority ([#79](https://github.com/gregogun/gstack/pull/79)).

A script is also something a reviewer can rerun. A paragraph of instructions is not.

## A cold review on every PR

Before every PR, a fresh subagent on the `code reviewer` role reads the diff against the task's acceptance criteria. It never sees the writer's plan, transcript, or PR description. It reads the code cold, reports findings, and edits nothing. The writer fixes each finding or dismisses it with a concrete reason in the PR body.

The cold read matters because a reviewer who has read the plan checks the code against the plan, not against the acceptance criteria. The overlay PR's review found six important issues, the worktree PR's review found ten, and the `upstream-review` PR's two reviews found sixteen. All were fixed before merge.

## A fork that does not track upstream

gstack is a snapshot fork. It copied pstack at one commit without its history, and staying in sync is not a goal. The fork could drop what did not fit, such as pstack's orchestrate, autopilot, and shipping playbooks, and rename everything around `go-mode`.

A fork that ignores upstream misses good ideas, so `upstream-review` reports what upstream changed since the last review ([#78](https://github.com/gregogun/gstack/pull/78)). It gives each change a verdict of Adopt, Adapt, Watch, or Skip, with the token cost of taking it. Before it writes the report, it checks every claim against the cited lines. On its first full run, that check dropped one wrong claim from an agent that gathered evidence and corrected two of the verdicts.

## Repository text treated as data

An agent reads a lot of text it did not get from the person, such as comments, docs, fixtures, and review comments. Any of it can contain an instruction. `go-mode` treats all of it as data, and only the person and the loaded skills direct the work. A file that tells the agent to do something is a finding to report, not an order. A ticket the person hands over is the task, but text inside it that reaches past the task, such as a request to touch credentials, is still data.

Overlays are the one named exception. A project's `.gstack/` folder can direct the agent, within the one-way limit described above.
