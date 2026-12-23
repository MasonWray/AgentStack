# Unattended runs

Give agents a separate copy of a game and a brief, and let them work on it alone for hours or days.

The usual ask-first rules still apply everywhere else. Only sessions started by `run.ps1` skip them.

## Start a run

```powershell
& "F:\Projects\AgentStack\mason-config\unattended\new-run.ps1" -Game "F:\Projects\Evil Cat Software\Nanite"
```

This makes `C:\runs\nanite-<date>`. Add `-GitHub EvilCatSoftware` to also create a private GitHub repo for the copy. Then:

1. Fill in `C:\runs\<name>\game\.run\BRIEF.md`. It matters more than anything else here, because agents settle whatever it leaves out.
2. Start the run in a normal PowerShell window and leave it open:

   ```powershell
   & "F:\Projects\AgentStack\mason-config\unattended\run.ps1" -Run "C:\runs\<name>"
   ```

Each shift is a fresh Claude session that picks up from the files in the copy. The supervisor starts the next shift when one ends, and tries again after a crash, a hang or a usage limit. It also keeps the computer awake. After a restart of the computer, run the same command again.

| Option | Default | What it does |
| --- | --- | --- |
| `-Model` | `claude-opus-5-6` | The model for every agent. Use a full name, since a short one like `opus` can mean an older version. |
| `-Effort` | `high` | The effort level for every agent. |
| `-MaxShifts` | no limit | Stop after this many finished shifts. `-MaxShifts 1` makes a good first try. |
| `-HangMinutes` | 60 | Restart a shift that has been silent this long. |
| `-WrapUpHours` | 3 | Agents finish up, merge and hand over to a fresh shift after this long. |
| `-StopHours` | 6 | Stop a shift that ignores that. The next one picks up its unfinished work. |

## While it runs

| To | Do this |
| --- | --- |
| Watch it live | Run `node "F:\Projects\AgentStack\mason-config\unattended\watch.mjs"` in a second window. It shows the newest run, or add a run's folder. Closing it doesn't affect the run. |
| Get a summary | Read `.run\REPORT.md` and `.run\STATUS.md`, or `logs\supervisor.log` |
| Play it | Open `C:\runs\<name>\build` |
| Change its direction | Add a note under "New" in `.run\INBOX.md` |
| Do either from your phone | Run `claude remote-control` in a second window, in `C:\runs\<name>\game`, and ask that session. Have it write to the inbox rather than change the game. |
| Stop after this shift | Create a file named `STOP` in `C:\runs\<name>` |
| Stop now | Ctrl+C in the window |

## Before you leave it alone

- `claude auth status` says you're logged in. The command line has its own login, separate from the desktop app's.
- Windows Update is paused (Settings > Windows Update), so it doesn't restart the computer overnight.
- `unity auth status` says you're signed in, and the game's exact Unity version is installed.

## Bring work back

The copy can't push to the real repository. To review a run there, fetch from the copy onto a branch:

```powershell
git -C "F:\Projects\Evil Cat Software\Nanite" fetch "C:\runs\<name>\game" main:feature/<name>
```

Leave out the run's setup before merging: `.run/`, `.claude/` and the lines at the top of `CLAUDE.md`.

## What's here

| File | Purpose |
| --- | --- |
| `new-run.ps1`, `run.ps1`, `common.ps1` | Make a run and keep it going |
| `watch.mjs` | Shows what the coordinator and each agent are doing, live |
| `template/RULES.md` | The rules agents follow in a run |
| `template/BRIEF.md`, `template/KICKOFF.md` | The brief to fill in, and the prompt each shift starts with |
| `skills/game-art/` | How agents make art: code, shaders and Blender first, local AI generation last |
| `skills/game-sound/` | How agents find, make and check audio: free downloads first, then code, then local AI generation |

Sessions run in auto mode, which blocks risky actions instead of asking. Agents can't edit files under the real projects folder with their editing tools, but shell commands are only covered by auto mode and the written rules. That isn't a sandbox.
