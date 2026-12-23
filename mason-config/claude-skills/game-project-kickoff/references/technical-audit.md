# Technical audit

Use this in phase 6 as a prompt for what to look for, not as a form to fill in. Skip what doesn't apply, and add what this particular game raises. The most valuable gaps are specific to the game's central idea.

## What to hunt for

- **Promises that collide.** Two reasonable statements that can't both hold once the game is running. Example: "every action is undoable" against a live simulation with people standing on the thing being undone.
- **Things that can't run where the docs assume.** A library that can't execute inside the job system, or a technique that needs offline baking when the content is made at runtime.
- **Words that hide a decision.** "One graph for everything", "tune later", "generated from the data".
- **Questions two agents would answer differently.** If nothing stops them diverging, write the rule down.
- **Reserved features the current design would rule out.** Mods against an asset format that can't load at runtime, for example.

## Order

List these by when they start to matter, so the early ones get settled first.

### Before the first code: how work gets done

- How an agent compiles, tests and proves its work, and whether several can work at once. Test this for real.
- What an agent can and can't observe: running the game, screenshots, simulated input. If there's no simulated input, tools must be callable from code.
- The definition of done, and code conventions.
- Repo setup: line endings, large-file storage and its real cost, the engine's merge tool, and which files only one agent should touch at a time.
- A license record, and which licenses are acceptable.

### Before the core systems: hard to change later

- The primary data representation, chosen to suit the game: grids, curves, voxels, tiles, nodes. One canonical form if possible.
- Numeric precision, world scale, units, axis and winding conventions, and where tolerances live.
- World shape: map size, height, terrain, what the player can change, hand-made or generated maps.
- How the main entities relate: what owns what, what's stored and what's derived, and what follows what when something is edited.
- Undo, if the game has it: what it does against live state, whether it expires, and whether commands record data changes or hand-write their reverse.
- Threading: who may change world data, what runs in jobs, what runs on background threads, how stale results are dropped.
- Rendering constraints the game creates: runtime-generated content, huge numbers of repeated objects, cutaways, transparency, and the honest visual expectation.

### Before the simulation and content

- The simulation loop, time scale, how visuals read simulation state, game speeds, what works while paused.
- Which durations run on which clock, if there's more than one.
- Pathfinding: libraries, how state limits routes, crowd behavior, rerouting after edits.
- Different kinds of movement, and how conflicts resolve (two vehicles meeting head-on).
- A performance target stated in the game's own terms, with an early stress test.
- Saves: format, IDs and whether they're reused, versioning and upgrades, what's derived and rebuilt, whether saving stalls the game, a readable debug export.
- Content: how it's referenced, where balance numbers live, what mods would need.

## Presenting them

Answer "is this worth doing" first, and give the grouped list once. Then take one area per message. For technical defaults, use a short numbered list where each item says what it is and why, in plain words, and ask for approval as a set. Note when a default also settles an open question elsewhere.

## Checking facts

Before recommending anything that costs money or carries a license, read the official source and link it:

- Free tiers and what happens at the limit. "Blocks at the limit" and "bills you" are very different answers.
- Library licenses, including those of code a library derives from. Check maintenance status too, and say if you couldn't confirm it.

Before recommending a workflow, try it on the developer's machine in temporary folders, without touching their open work, and clean up afterward. Report what worked, what didn't, and what you didn't test.
