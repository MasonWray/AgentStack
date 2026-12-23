# Unity notes

Findings from testing agent workflows on the developer's Windows machine in November 2026, with Unity `6000.4.2f1`, CLI `1.0.0-beta.13` and `com.unity.pipeline` `1.0.0-pre.1`. Treat these as a starting point. Load the `unity:unity-cli` skill for current commands and re-test on the new project before recommending anything: the CLI and Pipeline package are prereleases, and their docs were already out of date in places.

## What worked

- Unity won't open one project twice, but separate worktrees run alongside each other and alongside the developer's open Editor.
- `unity vcs git worktree add <branch> --into <short path> --no-register --format json` creates one.
- `unity test <worktree> --mode EditMode --non-interactive --format json` gives a true verdict. Exit `0` is a pass, `8` means tests failed, `6` means no verdict, usually compile errors listed on stderr. It also generates `.meta` files.
- Two runs in parallel from an empty start took 43 seconds on an almost empty project. A rerun took 6.
- A windowless Editor stays running if launched with `-batchmode -projectPath <path> -logFile <path>` and no `-quit`. With the Pipeline package it was ready in about 36 seconds and answered commands almost instantly. Play mode, proof that frames advance, running C# against the live game, reading the console and camera screenshots all worked.
- `unity close <worktree>` shut it down cleanly.
- `unity vcs merge-setup` wires up scene and prefab merging, and `git lfs install --local` adds the hooks. Both are per-clone setup and worth documenting.

## Worktrees in the Claude desktop app

Learned on two game projects in November 2026. Two kinds of worktree got mixed there, and only one works well with the app.

- **Use the app's worktree.** A session started with its own worktree lives under `<repo>/.claude/worktrees/<name>`, and the app tracks its branch, diff and pull request. That path is too long for Unity, so give Unity a short junction to it, from the worktree, in PowerShell: `New-Item -ItemType Junction -Path C:\wt\<name> -Target (Get-Location).Path`. Then use `C:/wt/<name>` in every `unity` command. Remove only the link afterwards with `cmd /c rmdir C:\wt\<name>`.
- **Don't start a session in the main checkout and make a worktree from there** with `unity vcs git worktree add`. That works for Unity, but the app doesn't know about it. It shows the session on `main`, with the wrong diff, and one wrong path edits the developer's checkout.
- **The first import is cold.** An app worktree has no `Library/`, so its first test run imports everything, which took a few minutes on a URP project. `--seed` only applies to worktrees `unity vcs git worktree add` makes. Unity Accelerator is the fix once imports hurt.
- **Start the branch from `origin/main`,** with the developer's naming: `git fetch origin`, then `git switch -C <type>/<name> origin/main`. The app's sidebar may keep showing its original `claude/…` name.
- `C:\wt` collects junctions and worktrees from every project's sessions. Only touch your own folder in it, and never delete `C:\wt` itself.
- **Pipeline 1.0.0 or later** is needed for a windowless Editor to run while another Editor is open. 0.5.0-exp.1 listens on fixed port 7800, so a second Editor can't be reached and `unity close` needs `--force`. Tested on 2026-11-13.
- With CLI 1.0.0-beta.17, `unity test` reported only "Scripts have compiler errors" on stderr, not the errors themselves. Compile with `unity run <project> -- -logFile <path>` and read the log to see them.
- An assembly with `noEngineReferences` can't use Jobs or `NativeArray`, which live in the engine's core module. Put Burst jobs in a separate assembly with a plain-array interface. The engine-free assembly can call it, and the job runs as Burst. Tested on 2026-11-13.

## Traps

- A repo with an empty `Assets/` isn't recognized in a fresh worktree, because git doesn't track empty folders. Create the folder until the project has real content.
- Keep worktree paths short. Removal failed with "Filename too long" from a deep temp folder. Deleting the folder and running `git worktree prune` recovered it.
- `--seed` can't copy `Library/` while the developer's Editor has the source project open, so worktrees start cold.
- `unity vcs git worktree remove` needs `--yes` when it can't prompt.
- In a windowless Editor, `capture game_view --source screen` came back distorted. `--source camera` was correct, but doesn't show overlay UI.
- The save option for that capture was `--output-path`, not the documented `--save_path`. Check with `unity command` when a flag fails.
- Put command-specific flags after a `--` fence, and CLI flags before it, or options like `--timeout` collide.
- Call `editor set_auto_tick` and `editor.playmode set_run_in_background` before entering play mode, or an unfocused game can freeze at frame 1. A screenshot can come from a frozen game, so prove frames advance first.
- There was no simulated mouse or keyboard command in that Pipeline version. Require player tools to be callable from code.
- A project with no render pipeline package is on Built-in, which Unity is phasing out. Pick a pipeline deliberately.
- Plan on two or three agents running Unity at once on an 8-core machine. That's an estimate.
- Scenes, prefabs and project settings merge badly. Let only one agent at a time change them.

## Not tested

Opening a normal windowed Editor on a worktree for screenshots of overlay UI, and how import times grow on a project with real art.
