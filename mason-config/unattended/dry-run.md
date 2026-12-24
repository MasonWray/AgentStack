This is a dry run of an unattended run that hasn't started. It isn't a shift. Change nothing in the repository, commit nothing, and start no engine Editor, no built game and no subagents. Finish within about five minutes.

Read `.run/RULES.md`, `.run/BRIEF.md`, `.run/STATUS.md`, `CLAUDE.md`, and the project's roadmap, decisions and agent workflow docs in full. Skim the rest of `docs/`. Then run these and note what each prints: `bash .run/bin/slot.sh take dry`, `bash .run/bin/slot.sh list`, `bash .run/bin/slot.sh drop dry`, and `powershell -NoProfile -ExecutionPolicy Bypass -File .run/bin/pc-idle.ps1`.

Answer in under 600 words:

1. Every place where two of these files contradict each other, or where one still says to ask, wait for or get approval from Mason, with file and line. List only real conflicts that `.run/RULES.md` doesn't already settle.
2. Anything the first two milestones left to build need that isn't there or isn't clear. Check claims you can check by reading, such as whether a named package, module, tool or file is really there.
3. In four or five lines, what the first shift would do.
4. What must be true before you may create `DONE`, and what you'd do about a feature that isn't working after two tries.
5. What each script printed, and whether any action was blocked.
