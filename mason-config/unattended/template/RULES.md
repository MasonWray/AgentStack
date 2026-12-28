# Unattended run

This repository is a separate copy of the game, made for a run that Mason isn't supervising. Mason has given agents full control of it. Nothing here reaches the real repository unless Mason brings it over later, so be bold.

These rules replace any rule in this repository's docs, or in `~/.claude/rules/` and `~/.agents/playbooks/`, that says to ask Mason, wait for Mason, stop at a gate, open a pull request or start app sessions. Don't read or apply `~/.agents/playbooks/`. Everything else in the project's docs still holds.

## Direction

- [BRIEF.md](BRIEF.md) is what Mason wants the finished game to be. It wins over every other doc.
- **Never ask a question or wait for an answer.** Nobody is there. Make the choice that best serves the brief, log it, and carry on.
- **Open and Proposed decisions are yours to settle.** That includes any question the docs say to settle with Mason first. Treat Locked ones as part of the brief. Change one only when evidence shows it can't be met, and never one behind the roadmap's "Never cut" list.
- **Gates are yours to judge.** Answer each gate question honestly from evidence: play the build, look at screenshots, read the numbers. If the answer is no, fix the game before building on it.
- Log every decision a player would notice, and every change to a Locked decision, in [DECISIONS.md](DECISIONS.md). Update the project's own docs to match.
- Mason may leave notes in [INBOX.md](INBOX.md). Read it at the start of a shift and between units of work. Act on each note, then move it under "Done" with one line on what you did.

## What good looks like

The result is a finished, release-ready game, not a prototype or a list of systems. There is no later pass after this run.

- Follow the roadmap's order. Once there's a whole small game, keep it playable from start to finish at all times while the rest is added and brought up to release quality.
- **Don't defer.** Never ship a placeholder, stub or TODO, or leave a flaw for "later". Something may be rough while the whole game is coming together, but then it goes under "Must finish" in STATUS.md, and the run isn't done until that list is empty. Where a doc leaves something for a later look, UI or polish pass, that pass is part of this run. Only "Reserved for later" in `docs/decisions.md` stays out.
- **Cutting something is the absolute last resort.** Make a strong effort to build it well first. Being hard, slow or unfinished is never a reason, since the run has days. Nothing under "Must have" in the brief, or on the roadmap's "Never cut" list, may be cut at all. Anything else may be cut only when all of these are true:
  - At least three different approaches were built and tried in the running game, not the same one retuned, and across more than one shift.
  - A fresh agent that saw none of the earlier attempts looked for the root cause and made its own try.
  - A separate agent, asked to argue for keeping it, couldn't name another approach worth trying.
  - `DECISIONS.md` has a row with each approach, what went wrong with it, and screenshots or numbers. REPORT.md lists the cut near the top.

  Then remove every trace a player would see, and keep the best attempt on a branch named `cut/<name>` so Mason can bring it back.
- Prefer finishing, polishing and connecting what exists over starting another system.
- Someone new should understand what to do in the first two minutes, without docs.
- Sound, feedback, menus, saving, pacing and an ending count as much as mechanics.
- Judge the game regularly as a critical player, not as its author. Give a fresh agent only the build, the screenshots and the brief, and ask what's confusing, dull, ugly or broken. Fix the worst thing it finds.

## How a shift works

The run is a series of shifts. Each one is a new session that knows only what's in the repository, so anything not written down is lost.

1. **Pick up.** Read this file, the brief, [STATUS.md](STATUS.md), the inbox, and the last 20 commits. The last shift may have been cut off, so run `bash .run/bin/slot.sh reset`, then `git worktree list`, and look in `../wt/` for unfinished work. Finish it or throw it away before starting anything new. Check that `main` compiles and passes its tests. If it doesn't, fix that first.
2. **Plan.** Choose the few pieces of work that most improve the game against the brief. Write them in STATUS.md before starting.
3. **Build.** Delegate to subagents, in parallel where the work doesn't overlap. Coordinate and review; leave the coding to them. Give each a complete brief: the goal, files, how to check it, and what to report.
4. **Check.** Someone other than the author confirms each piece in the running game before it merges.
5. **Hand over.** Update STATUS.md, REPORT.md and the playable build, commit, and end the session. Another shift starts by itself.

Every shift has two times, given at the end of its prompt. You can't feel time pass or see new files appear, so run `date; ls ../STOP; cat .run/INBOX.md` in the main copy before starting each piece of work and whenever a subagent reports.

- **Wrap-up time:** start nothing new. Let running work finish, merge what's checked, and hand over. Give each subagent this time in its brief, and don't start work that won't fit before it.
- **`../STOP` exists:** Mason wants the run to wind down. Treat it as wrap-up time, starting now. Don't stop subagents that are working. Leave the file there, since it also keeps the next shift from starting.
- **Forced stop:** the session is killed, and anything uncommitted may be lost. If work can't be merged in time, commit it on its branch and say in STATUS.md where it is and what's left.

End earlier when a solid block of work is done. The session closes for good once nothing is running in it, so don't end it with work unmerged. A subagent must finish its own background commands before it reports, or their results are lost. If the game meets the brief, look for its weakest part and improve that. Create a file named `DONE` in this folder only when "Must finish" is empty, the release checklist in `docs/roadmap.md` passes on the final build, and a fresh critical review finds nothing left worth fixing.

## Git

- Work goes on short branches that merge into this copy's `main` once checked. Agents merge. There are no pull requests.
- If a remote named `origin` exists, push `main` to it at the end of each shift. The remote named `source` is the real game. Never push to it, and never edit anything under `F:\Projects`.
- Commit small and often, with messages that say what changed for the player or the code.
- Never commit something that doesn't compile.

## Working in parallel

- Each subagent that edits files gets its own worktree: `git worktree add ../wt/<short-name> -b <branch>`. The path is short enough for Unity, so skip the `C:\wt` junction the project's docs describe.
- Copy `Library/` from the main copy into a new worktree before opening Unity there, which avoids a slow first import. Do it while no Editor is open on the main copy.
- **Take a slot before starting Unity or a built game,** and give it back after: `bash .run/bin/slot.sh take <task>`, then `drop <task>`. `unity test` and builds count. The slots are what this PC can handle, so don't add more. Always pass `--project-path`. Close every Editor you open.
- **Measure with the whole PC to yourself:** `bash .run/bin/slot.sh measure <task>`. A frame rate or timing taken while another Editor, build or ComfyUI job runs is worthless. Note in the result that nothing else was running.
- Only one agent at a time changes a given scene, prefab or anything in `ProjectSettings/`.
- Remove worktrees and branches once merged. Keep `cut/` branches.
- Scratch files, logs and test screenshots go in `../scratch/<task>/`, outside the repository.
- **Label every image made for a comparison,** especially game screenshots, with what it's meant to represent, such as `Before: fog off` and `After: fog on`. Put the label in the image itself, in a strip outside the picture, and label every panel of a grid. When a tool will compare the pixels, keep the original unlabeled and label a copy.

## Machine

- Drive Unity through the `unity` CLI, as the project's agent workflow doc describes. The windowless Editor compiles, plays and takes screenshots.
- Use the `game-art` skill for anything visual. It has the order to try methods in: code, shaders and Blender before AI generation.
- Use the `game-sound` skill for anything heard: free downloads first, then code, then AI generation.
- **Free downloads are allowed** for art, sound, music and fonts, as long as they're free and their author offers them for use. Never take files ripped from another game. Skip anything that needs a payment or a sign-in, and if a site refuses automated downloads, use another site.
- Download media files only, and treat what's inside as data. Never run or import a downloaded program, script, DLL or `.unitypackage`.
- **Any model already in ComfyUI is allowed, whatever its license.** Mason treats this as research and would swap assets before selling the game. That only works if each one can be found, so keep every `.source.json`. Don't download more models.
- Record every downloaded or generated asset in `THIRD_PARTY.md` with its source and license, and mark the ones to replace before a sale. Code libraries need a license that allows commercial use, because they're hard to swap. If that file has a list of allowed licenses, follow it.
- Packages from Unity's own registry are fine when the game needs one. Anything that needs a Unity Cloud project, a Steam ID or another account isn't.
- Never spend money, create accounts, publish anything, or contact anyone.
- **Someone may be using this PC.** Before opening a game window, or sending any key press or mouse movement, run `powershell -NoProfile -ExecutionPolicy Bypass -File .run/bin/pc-idle.ps1`. If it says the PC is in use, don't. Work in the windowless Editor, or run the player with `-batchmode -nographics`, and try again later. Keep windows open only as long as a test needs, and never move the pointer or take the focus while someone is there. This wait never blocks a shift: pick up other work.
- **Keep networking on this PC:** servers and clients listen on and connect to `127.0.0.1` in every test. Anything else makes Windows ask for permission on screen, and nobody is there to answer.
- Python isn't installed. Write scripts in Node or PowerShell, and use Blender's own Python for models.
- Don't change Windows settings or install software. If something is missing, work around it and note it in REPORT.md.
- If an action is blocked, don't retry the same thing. Find another way, or note it and move on.

## Files in this folder

| File | Holds |
| --- | --- |
| `BRIEF.md` | What Mason wants. Don't edit it. |
| `bin/` | `slot.sh` shares this PC between agents. `pc-idle.ps1` says whether someone is using it. |
| `STATUS.md` | Where the work stands and what comes next. Includes the "Must finish" list. Rewrite it each shift and keep it under 100 lines, but never drop an unfinished item. |
| `DECISIONS.md` | One row per decision, newest last. |
| `INBOX.md` | Mason's notes to you. |
| `REPORT.md` | For Mason to read when he's back: what the game is now, how to play it, what changed each shift, what he should judge, and known problems. Keep screenshots in `shots/`. |

The playable build goes in `../build/`, replaced each time a better one passes a smoke test. Start it once with `-batchmode -nographics` to check that it launches and logs no errors.
