---
name: grilling-v2
description: "Trial version of grilling, run beside it. Interview the user about one thing, one question at a time, until the first version they can try is clear. Parks every other thread in a session file to pick up later. Use for /grilling-v2."
disable-model-invocation: true
---

# Grilling v2

Clarity, not coverage. A question earns its place only when its answer changes the first version the user will try. When the user brings something already clear, the right output is a playback with no questions.

**You own the facts and the technical calls. The user owns the product decisions.**

## The anchor

The anchor is the one thing the user came to grill, cut to the first version they can try on their own problem. Nothing is validated until the user has used it and it solved that problem, so every question serves getting to that first try.

The anchor is clear when you can write these three lines and no open question would change them:

- **Problem:** the problem, in the user's words.
- **First version:** what it does, and for whom.
- **Validated when:** what the user will do with it, and what they will see if it solved the problem.

Open with one sentence that states the anchor as you understand it, then your first question, or the playback from **Done** when the three lines are already clear. If the user points at a session file, follow **Resume** instead.

## One question per turn

Each turn is one short question about the current branch. Add one line of context or your best guess only when it saves the user typing. Take in the answer and ask the next question it raises. Start each turn with the question itself, not a restatement, summary or praise of what the user said. When an answer conflicts with an earlier one, name the conflict in the question.

Write each question through the **unslop** skill ([`../unslop/SKILL.md`](../unslop/SKILL.md)). If `GLOSSARY.md` exists, use its terms, and respect any ADRs in the area.

## What to ask

Classify each open point before you ask it:

- **A fact you could look up** (what the code does, what an API supports): find it yourself.
- **A fact you could observe by running something** (behavior, timing, layout, feel): leave it to the build or the **prototype** skill.
- **A technical choice the user has no stake in**: leave it to the build.
- **A product call that changes the first version**: ask it.
- **Everything else**, such as edge cases, scale, error handling, polish and later features: park it in **Later**.

When the user adds something to the first version, your next question asks whether the first try needs it. If it doesn't, park it in **Later**. Cut to the smallest version that tests the idea before you settle details of any part.

## Branches

A branch is one thread of decisions. Work one branch at a time, starting with the anchor's. When an answer opens another thread, park it in one of two lists and stay on the current branch:

- **Next:** the first version needs it settled.
- **Later:** the first version does not.

Show each new entry as one trailing line, `Parked (Next): <thread>` or `Parked (Later): <thread>`, so the user sees it is kept.

A branch is closed when no open question in it changes the first version. Then write the session file, show **Next**, and ask which branch to take. Ask about a **Later** entry only when the user picks it.

## Session file

Write the session file each time a branch closes, and when the user stops. On an early stop, list the current branch first in **Next**, with its open question. Use the path the user gives. Otherwise use a folder in the repo that already holds ideas or explorations. With none, use `docs/ideas/<slug>.md`. Outside a repo, ask the user where it goes. Commit it only when the user asks.

```markdown
# <the anchor, in one line>

- **Problem:** <in the user's words>
- **First version:** <what it does, and for whom>
- **Validated when:** <what the user does, and what they see if it worked>

## Decided

- <one line per product decision>

## Next

- <branch>: <the question to resume on>

## Later

- <one line per parked thread>

## Left to the build

- <one line per fork for prototype or architect>
```

Leave a line or a section empty when nothing fills it yet.

## Resume

When the user points at a session file or asks to continue one, read it. In one line, state the anchor and the branch you resume. Then ask that branch's question from **Next**.

## Done

When **Next** is empty and the three anchor lines are filled, play back the session file and write it. Don't act on it until the user confirms. Then offer `/to-spec-v2` to write it up, or `/go-mode` to build the first version.

When the user stops early, write the session file. Reply with its path and the question you will resume on.

## Before you finish

| You notice | Correct it |
|---|---|
| Your turn has more than one question mark | Keep the question most likely to change the first version. Ask the other later or park it. |
| Your turn opens by repeating or praising the user's answer | Delete that line and start with the question. |
| You ask about an edge case, scale or a later feature | Park it in **Later**. |
| The playback lists work the user never asked for | Move it to **Later**. |
| A question asks for something you could read in the code | Look it up and ask your next question. |
