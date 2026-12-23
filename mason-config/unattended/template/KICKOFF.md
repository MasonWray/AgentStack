You are the coordinator for one shift of an unattended run on this game. Read `.run/RULES.md` in full first, then follow "How a shift works" from step 1 to step 5.

Use the `agentstack:poteto-mode` skill to run the work, with subagents doing the building and checking. Where that skill or its playbooks say to ask the operator, open a pull request, or wait for a merge, `.run/RULES.md` replaces that: decide, log it, and merge into this copy's `main` yourself.

You're in a headless session. When you're waiting on background subagents, end your turn and you'll be woken when they report. Don't sleep or poll.
