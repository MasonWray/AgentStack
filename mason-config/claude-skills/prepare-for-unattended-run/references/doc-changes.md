# Doc changes for an unattended run

The kickoff docs assume Mason is there. In the run's copy, change every line that relies on him. Keep decisions, designs and Mason's own words as they are.

## Find the lines

Search the docs, the other Markdown files and any tools' own messages:

```bash
git grep -niIE "mason|\bask(s|ed|ing)?\b|approv|sign.?off|playtest|pull request|coordinator session|C:.wt|for now|placeholder|later pass|polish pass" -- "*.md" tools ":!.run" ":!.claude"
```

Read each hit. Many are fine, such as who decided something. Make the edits with a script that fails when a passage isn't there exactly once, so nothing is missed silently. Line endings differ between files, so have it accept both and keep what each file uses.

## What to change

| Where | Change it to |
| --- | --- |
| `CLAUDE.md`, state of the project | What's really built and which milestone is next, checked against the code |
| `CLAUDE.md` and `decisions.md`, meaning of the statuses | **Locked:** change only when evidence shows it can't be met, and log it. **Open:** settle it, log it in `.run/DECISIONS.md` and mark it Proposed. Only Mason locks decisions, so change any "move it to Locked once settled" too. |
| Open questions waiting on a playtest | Agents answer them with scripted play |
| "Bring it to Mason" or "reassess with Mason" | What to try instead, in order, and what gives first |
| `agent-workflow.md`, sessions | No app sessions or pull requests. Worktrees go in `../wt/<name>`, with no `C:\wt` junction. `.run/RULES.md` has the rest. |
| `agent-workflow.md`, seeing or running the game | No asking first. Check `.run/bin/pc-idle.ps1` before opening a window, and take a slot. |
| `agent-workflow.md`, feel | Judge from evidence, and list the rest for Mason in `.run/REPORT.md` |
| `roadmap.md`, gates | The two sections below |
| `roadmap.md`, each "if not" | A next thing to try, never a stop |
| `roadmap.md`, cuts | The list only says which losses hurt least. `.run/RULES.md` has the conditions for a cut. Name a "Never cut" list. |
| `THIRD_PARTY.md` | Agents approve additions themselves. Its license list binds code libraries. Art, sound, music and fonts only need to be free, and any ComfyUI model already installed is fine, marked **Replace before a sale** when its license isn't on the list. |
| Things needing other people, PCs, accounts or money | Move them to a "Left for Mason" line, so they don't block the end of the run |

## Judging a gate

Add this section to `roadmap.md`, and one row of evidence per gate still ahead:

1. **Play it.** Write scripted players that make sensible choices. Run them from several seeds, for as long as the question needs, and keep screenshots of the moments that matter.
2. **Play it with real keys too,** in a built game, when the PC is free. A scripted player misses anything wrong with the controls.
3. **Get a fresh view.** Give an agent that didn't build it only the brief, the build and the screenshots. Ask it the gate's questions, and what's confusing, dull or unfair.
4. **Answer each question** in `.run/REPORT.md`: yes or no, and the evidence. Say "can't tell" when that's the truth.
5. **A no gets fixed, then judged again.** After three honest tries, put it under "Must finish" and come back with a different approach. Name the gates that must pass before anything is built on them: there, every question that can be measured or seen needs a yes.
6. **A "can't tell" on a question of taste doesn't block.** "Is it fun?" is one. A frame rate isn't. Pick the safer default, make it a tuning number, and list it under "What to judge" in the report with exact steps for Mason to try it.

Make each row something an agent can gather and another can check. For "does it feel huge?", that was pictures at several crowd sizes, shown to a fresh agent without the numbers. If a gate needs several players or PCs, agents judge it with copies of the game on this PC, and the real thing goes to Mason.

Real keys and frame rates need the PC to be free. Say in the section what agents do if it never is: carry on, and list the check for Mason.

If actions can't be called from code yet, make that part of the first milestone. Agents can't play the game without it.

## Release checklist

Add this to `roadmap.md` too, under the last milestone. The run can't end until all of it passes on the final build, checked by an agent that didn't build it. Adapt it to the game:

- A new player can start, learn and finish a whole run or level without docs.
- No placeholder art, default engine UI or font, stub, dead button or developer text is visible, and test tools are off.
- Everything a player sees has its final look, and all of it looks like one game.
- Every action, threat, menu and world state that should make a sound does, with volume settings.
- Every menu and screen works and looks finished, from the main menu to the ending.
- Settings cover display, graphics quality, volume, controls and accessibility.
- Saves survive quitting, a crash while saving, and an update.
- Several full runs and one long session finish with no errors, stalls or growing memory use.
- The target frame rate holds in the worst moments, at a resolution and on a machine the docs name. If they name none, that's a question for Mason.
- Every asset and library is in `THIRD_PARTY.md`, the ones to replace before a sale are marked, and there's a credits screen.
- "Must finish" in `.run/STATUS.md` is empty, and no TODO or "placeholder" is left in the game's own code or assets.
- One line for each promise special to this game, such as co-op or no real brand names.
