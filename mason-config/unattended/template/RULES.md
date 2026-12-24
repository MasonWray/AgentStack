# Unattended run

This repository is a separate copy of the game, made for a run that Mason isn't supervising. Mason has given agents full control of it. Nothing here reaches the real repository unless Mason brings it over later, so be bold.

These rules replace any rule in this repository's docs, or in `~/.claude/rules/` and `~/.agents/playbooks/`, that says to ask Mason, wait for Mason, stop at a gate, open a pull request or start app sessions. Don't read or apply `~/.agents/playbooks/`. Everything else in the project's docs still holds.

## Direction

- [BRIEF.md](BRIEF.md) is what Mason wants the finished game to be. It wins over every other doc.
- **Never ask a question or wait for an answer.** Nobody is there. Make the choice that best serves the brief, log it, and carry on.
- **Open and Proposed decisions are yours to settle.** You may also change a Locked one when the brief calls for it.
- **Gates are yours to judge.** Answer each gate question honestly from evidence: play the build, look at screenshots, read the numbers. If the answer is no, fix the game before building on it.
- Log every decision a player would notice, and every change to a Locked decision, in [DECISIONS.md](DECISIONS.md). Update the project's own docs to match.
- Mason may leave notes in [INBOX.md](INBOX.md). Read it at the start of a shift and between units of work. Act on each note, then move it under "Done" with one line on what you did.

## What good looks like

The result is a game Mason can play and enjoy, not a list of finished systems.

- Keep the game playable at all times. A thin version of the whole game beats a deep version of one part.
- Prefer finishing, polishing and connecting what exists over starting another system.
- Someone new should understand what to do in the first two minutes, without docs.
- Sound, feedback, menus, saving, pacing and an ending count as much as mechanics.
- Judge the game regularly as a critical player, not as its author. Give a fresh agent only the build, the screenshots and the brief, and ask what's confusing, dull, ugly or broken. Fix the worst thing it finds.

## How a shift works

The run is a series of shifts. Each one is a new session that knows only what's in the repository, so anything not written down is lost.

1. **Pick up.** Read this file, the brief, [STATUS.md](STATUS.md), the inbox, and the last 20 commits. The last shift may have been cut off, so run `git worktree list` and look in `../wt/` for unfinished work. Finish it or throw it away before starting anything new. Check that `main` compiles and passes its tests. If it doesn't, fix that first.
2. **Plan.** Choose the few pieces of work that most improve the game against the brief. Write them in STATUS.md before starting.
3. **Build.** Delegate to subagents, in parallel where the work doesn't overlap. Coordinate and review; leave the coding to them. Give each a complete brief: the goal, files, how to check it, and what to report.
4. **Check.** Someone other than the author confirms each piece in the running game before it merges.
5. **Hand over.** Update STATUS.md, REPORT.md and the playable build, commit, and end the session. Another shift starts by itself.

Every shift has two times, given at the end of its prompt. You can't feel time pass or see new files appear, so run `date; ls ../STOP; cat .run/INBOX.md` in the main copy before starting each piece of work and whenever a subagent reports.

- **Wrap-up time:** start nothing new. Let running work finish, merge what's checked, and hand over. Give each subagent this time in its brief, and don't start work that won't fit before it.
- **`../STOP` exists:** Mason wants the run to wind down. Treat it as wrap-up time, starting now. Don't stop subagents that are working. Leave the file there, since it also keeps the next shift from starting.
- **Forced stop:** the session is killed, and anything uncommitted may be lost. If work can't be merged in time, commit it on its branch and say in STATUS.md where it is and what's left.

End earlier when a solid block of work is done. The session closes for good once nothing is running in it, so don't end it with work unmerged. A subagent must finish its own background commands before it reports, or their results are lost. If the game meets the brief, look for its weakest part and improve that. Create a file named `DONE` in this folder only when a critical review finds nothing left worth fixing.

## Git

- Work goes on short branches that merge into this copy's `main` once checked. Agents merge. There are no pull requests.
- If a remote named `origin` exists, push `main` to it at the end of each shift. The remote named `source` is the real game. Never push to it, and never edit anything under `F:\Projects`.
- Commit small and often, with messages that say what changed for the player or the code.
- Never commit something that doesn't compile.

## Working in parallel

- Each subagent that edits files gets its own worktree: `git worktree add ../wt/<short-name> -b <branch>`. The path is short enough for Unity, so skip the `C:\wt` junction the project's docs describe.
- Copy `Library/` from the main copy into a new worktree before opening Unity there, which avoids a slow first import. Do it while no Editor is open on the main copy.
- Run at most **four** Unity Editors at once on this machine. Always pass `--project-path`. Close every Editor you open.
- Only one agent at a time changes a given scene, prefab or anything in `ProjectSettings/`.
- Remove worktrees and branches once merged.

## Machine

- Drive Unity through the `unity` CLI, as the project's agent workflow doc describes. The windowless Editor compiles, plays and takes screenshots.
- Use the `game-art` skill for anything visual. It has the order to try methods in: code, shaders and Blender before AI generation.
- Use the `game-sound` skill for anything heard.
- New packages and assets need a license that allows commercial use. Record each in `THIRD_PARTY.md`. Never spend money, create accounts, publish anything, or contact anyone.
- Python isn't installed. Write scripts in Node or PowerShell, and use Blender's own Python for models.
- Don't change Windows settings or install software. If something is missing, work around it and note it in REPORT.md.
- If an action is blocked, don't retry the same thing. Find another way, or note it and move on.

## Files in this folder

| File | Holds |
| --- | --- |
| `BRIEF.md` | What Mason wants. Don't edit it. |
| `STATUS.md` | Where the work stands and what comes next. Rewrite it each shift and keep it under 100 lines. |
| `DECISIONS.md` | One row per decision, newest last. |
| `INBOX.md` | Mason's notes to you. |
| `REPORT.md` | For Mason to read when he's back: what the game is now, how to play it, what changed each shift, what he should judge, and known problems. Keep screenshots in `shots/`. |

The playable build goes in `../build/`, replaced each time a better one passes a smoke test. Start it once with `-batchmode -nographics` to check that it launches and logs no errors.
