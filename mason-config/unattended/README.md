# Unattended runs

Give agents a separate copy of a game and a brief, and let them work on it alone for hours or days.

The usual ask-first rules still apply everywhere else. Only sessions started by `run.ps1` skip them.

## Start a run

The easiest way is to ask Claude to use the `prepare-for-unattended-run` skill. It does the steps below, writes the brief, adapts the game's docs and tests the setup.

By hand:

```powershell
& "F:\Projects\AgentStack\mason-config\unattended\new-run.ps1" -Game "F:\Projects\Evil Cat Software\Nanite"
```

This makes `C:\runs\nanite-<date>`. Add `-GitHub EvilCatSoftware` to also create a private GitHub repo for the copy. Then:

1. Fill in `C:\runs\<name>\game\.run\BRIEF.md`. It matters more than anything else here, because agents settle whatever it leaves out.
2. Add `-DryRun` to the command in step 3. One agent reads the setup and reports what's wrong with it. It changes nothing.
3. Start the run in a normal PowerShell window and leave it open:

   ```powershell
   & "F:\Projects\AgentStack\mason-config\unattended\run.ps1" -Run "C:\runs\<name>"
   ```

Each shift is a fresh Claude session that picks up from the files in the copy. The supervisor starts the next shift when one ends, and tries again after a crash, a hang or a usage limit. It also keeps the computer awake. After a restart of the computer, run the same command again.

| Option | Default | What it does |
| --- | --- | --- |
| `-Model` | `claude-opus-5-6` | The model for every agent. Use a full name, since a short one like `opus` can mean an older version. |
| `-Effort` | `high` | The coordinator's effort level, and the highest an agent can get. |
| `-MinEffort` | `medium` | The lowest level the coordinator can give an agent. It chooses by the guide in `agent-effort.md`, and `agent-effort.mjs` refuses any other level. Use `-MinEffort high` to run every agent at high. |
| `-TrimAt` | `250000` | The size, in tokens, at which an agent's context is trimmed to a summary. Lower uses less of the usage limit, but agents lose details more often. `agent-context.mjs` tells each agent to keep notes, using `agent-context.md`. |
| `-MaxShifts` | no limit | Stop after this many finished shifts. `-MaxShifts 1` makes a good first try. |
| `-HangMinutes` | 60 | Restart a shift that has been silent this long. |
| `-WrapUpHours` | 3 | Agents finish up, merge and hand over to a fresh shift after this long. |
| `-StopHours` | 6 | Stop a shift that ignores that. The next one picks up its unfinished work. |

## While it runs

| To | Do this |
| --- | --- |
| Watch it live | Run `node "F:\Projects\AgentStack\mason-config\unattended\watch.mjs"` in a second window. It shows the newest run, or add a run's folder. Closing it doesn't affect the run. |
| Watch it in a browser | See [Dashboard](#dashboard) |
| Get a summary | Read `.run\REPORT.md` and `.run\STATUS.md`, or `logs\supervisor.log` |
| Play it | Open `C:\runs\<name>\build` |
| Change its direction | Add a note under "New" in `.run\INBOX.md` |
| Do either from your phone | Run `claude remote-control` in a second window, in `C:\runs\<name>\game`, and ask that session. Have it write to the inbox rather than change the game. |
| Wind it down | Create a file named `STOP` in `C:\runs\<name>`. The coordinator sees it the next time an agent reports back, then starts nothing new, lets running work finish and hands over. No other shift starts. Delete the file before starting the run again. |
| Stop now | Ctrl+C in the window |

## Dashboard

`watch.mjs` as a web page. It needs [Bun](https://bun.sh).

```powershell
bun "F:\Projects\AgentStack\mason-config\unattended\dashboard\start.ts"
```

This opens the newest run in the browser. Add a run's folder to see that one instead, or `--no-open` to only print the address. Press Ctrl+C to close it. It only reads the run's files, and only this computer can open the page.

| Part | What it shows |
| --- | --- |
| Top | The state of the run, and the current shift's wrap-up and forced-stop times |
| Claude usage | How much of the 5-hour and 7-day limits the whole account had used, when that was read, and when each limit resets. Readings come from the logs, so they stop when the run does. |
| Who's working | The coordinator and each agent, what each did last, and how busy each has been. Select one to see only its activity. |
| Activity | The same lines as `watch.mjs`, newest first |
| Shifts | How each shift ended. Select an older one to look back at it. |
| The agents' own notes | `STATUS.md` and `REPORT.md` |

Red means a whole shift stopped early. A single step that didn't work is normal, and stays gray. News from `supervisor.log` shows up about three seconds late, here and in `watch.mjs`, because reading that file at the wrong moment could end a run started with an older `run.ps1`.

To work on the dashboard, run `bun test`, `bun run typecheck` and `bun run build` in its folder. `bun run dev` reloads the page as you edit, and needs `start.ts` running too.

## Before you leave it alone

- `claude auth status` says you're logged in. The command line has its own login, separate from the desktop app's.
- Windows Update is paused (Settings > Windows Update), so it doesn't restart the computer overnight.
- `unity auth status` says you're signed in, and the game's exact Unity version is installed.

## Bring work back

The copy can't push to the real repository. To review a run there, fetch from the copy onto a branch:

```powershell
git -C "F:\Projects\Evil Cat Software\Nanite" fetch "C:\runs\<name>\game" main:feature/<name>
git -C "F:\Projects\Evil Cat Software\Nanite" lfs fetch "file:///C:/runs/<name>/game" feature/<name>
```

The second line brings the large files, for a game that uses Git LFS. Without it, switching to the branch fails with "smudge filter lfs failed".

Leave out the run's setup before merging: `.run/`, `.claude/` and the lines at the top of `CLAUDE.md`.

## What's here

| File | Purpose |
| --- | --- |
| `new-run.ps1`, `run.ps1`, `common.ps1` | Make a run and keep it going |
| `watch.mjs` | Shows what the coordinator and each agent are doing, live |
| `dashboard/` | The same in a browser |
| `template/RULES.md` | The rules agents follow in a run |
| `template/bin/` | `slot.sh` shares the PC between agents, four Unity Editors at a time. `pc-idle.ps1` says whether someone is using it. |
| `dry-run.md` | What `-DryRun` asks |
| `template/BRIEF.md`, `template/KICKOFF.md` | The brief to fill in, and the prompt each shift starts with |
| `skills/game-art/` | How agents make art: code, shaders and Blender first, local AI generation last |
| `skills/game-sound/` | How agents find, make and check audio: free downloads first, then code, then local AI generation |

Sessions run in auto mode, which blocks risky actions instead of asking. Agents can't edit files under the real projects folder with their editing tools, but shell commands are only covered by auto mode and the written rules. That isn't a sandbox.
