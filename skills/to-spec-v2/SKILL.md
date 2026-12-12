---
name: to-spec-v2
description: "Trial version of to-spec, run beside it. Turn a settled conversation or a grilling-v2 session file into a short spec for the first version, with how the user will validate it and only the tests that name a bug. Use for /to-spec-v2, usually after /grilling-v2."
disable-model-invocation: true
---

# To Spec v2

Spec the first version the user will try, nothing more. A test earns its place by naming a bug that running the feature would miss. For a first version that is not yet validated, the usual answer is no tests.

**You own the synthesis. The user owns the decisions, and they are already made.** Do not interview the user.

## Steps

1. **Check the decisions exist.** You need what the first version does, who it's for, what's out of scope, and how the user will know it solved their problem. A **grilling-v2** session file holds all four. If the conversation hasn't settled them, stop and offer `/grilling-v2` first.
2. **Ground in the repo.** Read the code the feature touches. If `GLOSSARY.md` exists, use its terms throughout the spec, and respect any ADRs in the area.
3. **Decide how it gets checked.** Validation comes first: the user runs the first version on their own problem, as the conversation settled. Then propose a test only for a path that meets both conditions:
   - A break costs money, data or access, or breaks the feature's core promise.
   - Running the feature would not show the break, because it is silent, rare, or shows up only later.

   For each one, name the bug it catches and the highest existing seam that catches it, per the **test-where-the-bug-lives** principle skill ([`../principle-test-where-the-bug-lives/SKILL.md`](../principle-test-where-the-bug-lives/SKILL.md)). Where the seam crosses a dependency, say how the test crosses it, per the **architect** skill's [`references/dependencies.md`](../architect/references/dependencies.md). Size the tests to this feature's risk. The number of tests the repo already has is not a reason to add more.
4. **Ask one message.** Ask whether the spec goes to tickets next or gets built directly, and if directly, whether by an agent or a human. When step 3 proposed tests, list them in the same message for the user to confirm or cut.
5. **Write the spec** from the template below, through the **technical-writing** skill ([`../technical-writing/SKILL.md`](../technical-writing/SKILL.md)).
6. **Publish it.** Use the tracker the user names. Otherwise use what the repo already uses: GitHub issues when the remote is on GitHub and `gh` works, or a folder that already holds specs. With neither, write `docs/specs/<slug>.md`.
   When the spec gets built directly, label it `ready-for-agent` or `ready-for-human`. On GitHub, run `gh label create <label> --force` first so the label exists, then apply it. In a local file, add a `Status: <label>` line under the title. A spec headed for tickets gets no label, because the tickets carry them.
7. **Offer the next step:** `to-tickets` to split it into slices, or `/go-mode` to build it when an agent builds it directly.

## Template

```markdown
## Problem

The problem the user faces, from their perspective.

## Solution

The first version, from the user's perspective.

## Validation

What the user will do with the first version, and what they will see if it solved the problem.

## User stories

1. As a <actor>, I want <feature>, so that <benefit>

One story per behavior of the first version. Cover only the edge cases the conversation settled.

## Implementation decisions

The decisions already made: modules built or changed, their interfaces, schema changes, API contracts, specific interactions.

## Left to the build

Forks the conversation handed to a prototype or to `architect`, one line each.

## Testing

The tests confirmed in step 4, each with the bug it catches and its seam. "None" when no path qualifies. Everything else is checked by running it.

## Out of scope

What this spec leaves out, including every **Later** entry from a grilling-v2 session file.
```

No file paths or code snippets, because they go stale fast. The exception is a snippet from a prototype that states a decision more precisely than prose can, such as a state machine, reducer, schema, or type shape. Inline only the decision-rich part and note that it came from a prototype.

## Reply

The spec's link or path, its Validation line, the confirmed tests or "None", the label if one was applied, and the next step.

## Before you finish

| You notice | Correct it |
|---|---|
| A Testing entry names a seam but no bug | Name the bug it catches, or delete the entry. |
| A Testing entry covers a break the user would see the first time they run it | Delete it. Running it is the check. |
| A user story covers an edge case the conversation never settled | Move it to Out of scope. |
| The Validation section is empty or says "tests pass" | Write what the user does and sees, from the conversation. If it was never settled, offer `/grilling-v2`. |
