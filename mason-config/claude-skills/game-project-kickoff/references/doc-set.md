# The doc set

What to write in the first draft. Keep each doc short enough to be read before work starts. Docs describe intent and constraints, not a copy of the code. Adapt the gameplay docs to the game; the rest are nearly always worth having.

```
CLAUDE.md                  the agent guide
README.md                  a pitch and a list of links
docs/vision.md
docs/decisions.md
docs/glossary.md
docs/architecture.md
docs/gameplay/<system>.md  one per major system
docs/roadmap.md            written in phase 5
docs/agent-workflow.md     written in phase 6
THIRD_PARTY.md             written in phase 6
```

If the repo already has one of these, read it and build on it.

## CLAUDE.md

- What the game is, in a few sentences, and the state of the project.
- A table: which doc to read for which kind of task.
- How to treat each decision status.
- Rules that hold everywhere: the few design and architecture rules that would be most expensive to break, plus team reality, naming, locale, and that references are never copied.
- Engine basics and git rules.

## docs/vision.md

- The pitch.
- Three to five pillars. Every feature should serve one.
- Reference games, grouped by what each is a reference for, with how sure we are of each.
- What the game is not. This is where the most scope gets saved.
- Production reality: who is building it, what that rules in and out, and how the look will be achieved on that budget.

## docs/decisions.md

The register every other doc defers to. Four statuses:

| Status | Meaning | Table columns |
| --- | --- | --- |
| Locked | Decided by the developer. Do not change without them. | Decision, Date |
| Proposed | A sensible default. Build on it and mention when you do. | Decision, Where |
| Open | Not decided. Ask before settling it in code. | Question, Recommendation |
| Reserved for later | Out of scope now, wanted later. Don't build it or rule it out. | Feature, Keep possible by |

In the first draft, only what the developer actually said is Locked. When they settle something, move it to Locked with the date, in the same change as the doc updates.

## docs/glossary.md

The genre's real terms, with the name to use in code, grouped by area. Without this, agents name the same thing three ways. Include game and tool vocabulary as it's invented, and explain any naming call that isn't obvious.

## docs/architecture.md

Principles, project layout with dependency direction, expected packages, and a section per major technical area. Mark it all proposed until phase 6 settles it. Write down the reasoning for anything an agent might otherwise "fix".

## docs/gameplay/

One doc per major system. Split by how the game is actually played, for example construction, world systems, simulation, economy. Each follows this shape:

- A status line.
- How the system works, for the player and as a model.
- **Design constraints (keep these):** the handful of rules that must survive implementation.
- **Open questions:** smaller unknowns that can wait until someone builds the system.

Mark each mechanic you invented as proposed, and link to the register rather than repeating it.

## docs/roadmap.md

See phase 5. Include a "current milestone" line for agents to keep updated, how to use the doc, milestones with "done when" or gates, and what to cut first.

## docs/agent-workflow.md

How to work without disturbing the developer, how to compile and test, how to see the running game and what that can't do, how to clean up, the definition of done, and code conventions. Say which commands were tested and when.

Also how sessions are organized when several agents build the game at once in the Claude desktop app. If a parent folder's `CLAUDE.md` already sets these rules, link to it instead of repeating it.

- **The session tree.** One coordinator session in the main checkout tracks the roadmap and never edits files. It starts one session per milestone. Each milestone session starts one session per independent subtask.
- **Worktrees.** Every session that changes files starts in its own app worktree, never in the main checkout. A session started in the main checkout that makes its own worktree shows as `main` in the app, with the wrong diff, and risks editing the developer's checkout.
- **Branches.** Each branch starts from the latest `origin/main` with the developer's branch naming, and one pull request goes into `main`. There are no milestone branches.
- **Merges.** The developer merges. When `main` moves, merge it into the branch rather than rebasing a pushed one. Only one session at a time owns files that merge badly, such as scenes and project settings.

For Unity, the app worktree's path is too long, so the workflow needs a short junction to it. See `unity.md`.

## THIRD_PARTY.md

A table of every library and external asset, with its source and license, starting empty.
