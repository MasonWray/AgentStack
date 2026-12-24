---
name: prepare-for-unattended-run
description: Prepare a documented game for a swarm of agents to build unattended over hours or days. Makes a separate copy with the unattended kit, writes the brief, adapts the docs so agents judge gates and settle open questions themselves, checks the tools, proves the compile, test, screenshot and build steps on this PC, and dry-runs the setup. Use when Mason asks to prepare, set up or get a game ready to run unattended, overnight, over a holiday or with a swarm, or says "do what we did for Nanite and EonHorde". Picks up where game-project-kickoff ends. It never starts the run and is not for ordinary supervised work.
---

# Prepare for an unattended run

Turn a game with settled docs into a run folder that Mason can start with one command and leave alone for days. Nobody answers questions during the run, so find and fix here whatever would make an agent stop, guess or wait.

The kit is `F:\Projects\AgentStack\mason-config\unattended`. Read its `README.md` first. If it's missing, the AgentStack checkout may be on a branch without it: tell Mason, and don't switch branches or rebuild it.

**Limits**

- Change only the run's copy and the PC setup Mason approves. The real repository stays as it is.
- Don't start the run. Mason does, after reading the brief.
- Don't close another run's Editors or games. If a run is using the PC, do everything that only reads or edits text, and leave whatever needs an Editor, Blender, ComfyUI or a game for when it ends. Never report a skipped check as done.
- Follow Mason's usual rules yourself, with one exception: commit straight to the run copy's own `main`. Never push it.

## 1. Read everything

1. Every doc in the game's repository, in full. The brief and the doc changes come from them.
2. The kit's `template/` folder and `skills/`, which are what agents will be told.
3. The newest earlier run in `C:\runs`, if there is one: its `.run/REPORT.md`, and what its agents fixed in `.run/` and `docs/agent-workflow.md` after the setup. A fix that helps every game goes in the kit. Say so, and commit it there.

Stop and suggest the `game-project-kickoff` skill if the game has no roadmap with milestones, or no decisions register. Agents would be inventing the game.

Check that everything Mason wants in the run is committed, since the copy gets only commits.

## 2. Check this PC

Find what's missing now, since some of it needs Mason at the keyboard.

- The exact engine version the project names, with the build modules its docs call for. For Unity, use `references/unity.md`.
- Every tool, package, add-on and model the docs or the roadmap's first milestones rely on. Run each one, rather than trusting that it's installed.
- Logins: `claude auth status`, and the engine's own.
- Free disk space, Git LFS if the game uses it, and any other run going.
- The hardest art or content the game needs, and whether agents can make or get it with no sign-in and no payment. Try the riskiest one for real.

## 3. Ask Mason once

Read first, then ask everything in one go with `AskUserQuestion`, each with a recommendation. Ask only what the docs don't settle and agents shouldn't:

- Locked decisions that may not all fit together, and which gives first. EonHorde example: crowd size, looks and frame rate, where sharpness gives first.
- Installs, downloads and terms.
- Content only Mason can supply.
- What he thought of the last build he played, if a milestone is waiting on his verdict.

Leave everything else that's open for the agents. Once the copy exists, record his answers there as Locked decisions, and tell him they aren't in the real repository.

These already apply to every run, so don't ask again: agents judge gates, the goal is a finished game, cutting is the last resort, free downloads and local AI models are allowed, and networking stays on this PC.

## 4. Make the copy

```powershell
& "F:\Projects\AgentStack\mason-config\unattended\new-run.ps1" -Game "<game folder>"
```

It copies the checked-out commit to `C:\runs\<game>-<date>`. Use `-Ref` for another branch or commit, and `-Name` if that folder exists.

Everything from here on happens in `C:\runs\<name>\game`, on its own `main`. Commit after each step.

## 5. Write the brief

Fill in every part of `.run/BRIEF.md` from the docs and Mason's own words. It wins over every other doc, so mark each line that's your reading rather than his with (Claude), and list those for him at the end.

- Keep the opening paragraph about a finished product.
- **Must have:** a whole game from start to end, the release checklist passing, and each thing he's said matters most. Nothing here can ever be cut, so say that the roadmap's list of possible cuts is part of the goal but not a must-have. Point at doc sections rather than copying them.
- **Must not have:** the docs' "what the game is not" list, everything under "Reserved for later", and names, art, UI or levels copied from another game.
- **If agents run out of obvious work:** the first minutes for a new player, then the game's own riskiest or weakest part.

## 6. Adapt the rules and docs

`.run/RULES.md` already has the rules that apply to every game. Add only what this game needs, such as a tested way to make its hardest art, or a milestone that must be proven before others start. For HDRP games, set `SLOTS=3` in `.run/bin/slot.sh`.

Then change the docs as `references/doc-changes.md` says, so nothing tells an agent to ask, wait for or get approval from Mason.

## 7. Set up the repository and prove the workflow

Do the setup the roadmap's first unfinished milestone lists, such as LFS, packages and leftover template files, if it hasn't been done. Leave the game itself to the run. Text-only setup can go ahead while the PC is busy.

Then go through the workflow as an agent would, in a throwaway worktree under `../wt/`: compile, run a test, see the game without a window, build it, and start the build without a window. Look at the pictures. `references/unity.md` has commands that worked here.

Write what worked, how long it took and what surprised you in `docs/agent-workflow.md`. Mark anything untested as *verify*. Remove the throwaway worktree and test files.

## 8. Dry-run it

Update `.run/STATUS.md` with what's set up, what's tested and where the first shift should start. Commit, then:

```powershell
& "F:\Projects\AgentStack\mason-config\unattended\run.ps1" -Run "C:\runs\<name>" -DryRun
```

One agent with the run's real settings reads everything and lists contradictions, gaps and blocked actions. Check each claim yourself, fix the real ones, and run it again if you changed more than wording.

## 9. Hand over

Check that the copy's `git status` is clean, none of your Editors are open, no `STOP` or `DONE` file exists, and the real repository is unchanged. Then tell Mason:

- The brief's path, and the lines in it marked (Claude).
- What you installed, what you tested, and what you couldn't.
- What only he can judge or test after the run.
- To pause Windows Update, and how much of the usage limit is left, from the `rate_limit_event` lines in `logs\dry-run.jsonl`.
- The start command, `& "F:\Projects\AgentStack\mason-config\unattended\run.ps1" -Run "C:\runs\<name>"`. Suggest `-MaxShifts 1` for a first try.
- How to watch it, and that a file named `STOP` in the run folder winds it down.
