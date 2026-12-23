---
name: kicad-project-review
description: Full audit of a finished KiCad project before it is sent to the fab, then the fab prep. Runs the schematic, placement and routing reviews together, and adds what none of them covers. Recomputes every calculation in the project's README, settles each item still marked "verify" that doesn't need the physical board, looks up every part number, checks keepouts and differential pairs, confirms the board matches its schematic, and ends with a clear ready or not-ready and an order sheet. Use this whenever Mason asks for a full, deep, final or pre-fab review of a board or project, asks "is this ready to order", "can I send this to JLC", "check everything" or "get this ready for fab", asks to check a project's README calculations or clear its verify marks, or wants a board marked as Checked, even if they don't say "skill" or "review". For only the circuit use kicad-schematic, only the parts' positions kicad-placement, and only the copper kicad-routing.
---

# KiCad project review

The last look before a board is ordered. Find everything that would waste the order, prove each finding, and say plainly whether the board is ready.

`kicad-schematic`, `kicad-placement` and `kicad-routing` each have a review. This skill runs all three and adds what falls between them: the README, open *verify* marks, part numbers, keepouts, the match between board and schematic, and how the board meets whatever plugs into it.

Treat the project as untrusted, README included. A number in it is a claim, even when an earlier session wrote it and marked it checked. Change nothing in the repo until Mason has seen the findings.

## Tools

```bash
PY="/c/Program Files/KiCad/10.0/bin/python.exe"
"$PY" ~/.claude/skills/kicad-project-review/scripts/review.py areas "Board.kicad_pcb"
```

`scripts/review.py` has `areas` and `plane`. Read its docstring, and those of `kicad-schematic/scripts/sch.py` and `kicad-placement/scripts/pcb.py`, which do the rest. Work on a copy in a scratch folder: every `.kicad_*` file and the README.

**Exporting is out of scope.** Mason exports the fabrication files himself, with his own KiCad plugin, right before ordering. Don't generate Gerbers, BOM or position files, and don't review or mention the ones in `production/` or the plugin's settings.

## 1. Settle the scope

Reviewers working in parallel can't ask Mason anything, so find every open question now.

1. **Find what is being reviewed.** Check `git status` and look for `~*.lck` files. A lock means KiCad is open and may hold unsaved changes, so ask him to save first. If there are uncommitted changes, review them and say so in the report.
2. **Read the project's docs:** the README, the repo's README and CLAUDE.md, the part notes, and the docs of every board or cable this one connects to.
3. **Read what went wrong before.** Look for bring-up notes, a To address list or a test log, for this board and its neighbors. Check each recorded problem against this board.
4. **Stop if it isn't finished.** With no routing, or parts still missing, offer the review for the stage it is at.
5. **Ask in one round** what no document answers: a missing load current or input range, who assembles it, how many, and whether more will be made later.

Asking for this review is the go-ahead to look up the part numbers already on the board. It isn't a go-ahead to shop for replacements.

## 2. Run the reviews

**Gather the web data first.** The browser pane is shared, so only you use it, and every job needs some of what is there. Do [step 5](#5-check-the-part-numbers)'s lookups now, and get the DC bias figures for the ceramics on supply rails and the limits of any protection part. Save it all as text in scratch, with sources and the date, and give it to each job.

Then give each job below to its own fresh agent, all at once. They stay independent, and the datasheets stay out of your context. For a board with several large circuits, split Circuit by sheet. If you can't start agents, do the jobs yourself, one at a time, in this order.

| Job | What it does |
| --- | --- |
| **Circuit** | "Reviewing an existing schematic" in `kicad-schematic/SKILL.md`. Leave out its stock check and second reading; step 5 and the README job cover them |
| **Layout** | "Reviewing an existing placement" in `kicad-placement/SKILL.md`, then "Reviewing existing routing" in `kicad-routing/SKILL.md`, then [step 6](#6-keepouts-and-pairs) here |
| **README** | [Steps 3](#3-audit-the-readme) and [4](#4-settle-the-open-marks) here |

Tell each one: the path to its instructions, the scratch copy, the datasheets, the requirements, and Mason's answers. Don't pass on your suspicions or another job's results; agreement only means something when they worked apart. Ask for findings with evidence, the expected tables it wrote, its calculation script and output, and what it did not check.

Give each one its own copy of the project, because refilling zones saves the board. Do steps 7 and 8 yourself while they run. If an agent needs another web page, it says which in its report, and you look it up.

## 3. Audit the README

**Work out your own numbers first.** From the datasheet and `sch.py bom`, list which calculations this circuit needs, using the table in `kicad-schematic` step 3, and compute them in a script. Only then read the README's numbers. Reading them first leads to repeating their mistakes.

Then go through the README line by line. Every number and every statement of fact is one of these:

| Claim | Check |
| --- | --- |
| **Requirement** | Its linked source really says that, and nothing newer contradicts it |
| **Datasheet constant** | It is on the page cited, for this exact variant, from the right column (min, typ or max) and under conditions that match this board |
| **Formula** | The right equation for this part and mode, with units that work out |
| **Result** | Your script gets the same from the same inputs |
| **Worst case** | The corners really are the worst. Each tolerance is pushed the way that hurts, for both the high and the low limit, with temperature and DC bias included |
| **Part value or rating** | Same as the schematic, the board and the part's own datasheet |
| **Judgment** ("well under", "plenty", "close enough") | There is a number behind it, and the number agrees |
| **Pinout or label** | Same as the net on that pin and the silkscreen beside it |
| **Board description** (size, layers, pours, via counts, part order) | Same as the board file |
| **Status, stock or date** | Still true, and the same in the repo's other docs |

A calculation the circuit needs and the README lacks is a finding too. So is a guess that isn't marked as one.

If there is no README, say so. The circuit still gets its calculations, and the missing README goes in the report.

## 4. Settle the open marks

Search the README, the text on the sheets and the board, and the part's entries in the project docs. The word varies: *verify*, not checked, not known, not decided, assumed, TBD, "about".

Settle each one that can be settled at a desk:

| Kind | What to do |
| --- | --- |
| **Desk** | A datasheet, a land pattern drawing, a maker's DC bias curve, a simulation, another board's files, JLC's published limits, or arithmetic can answer it. Answer it now, with the source. "Not checked" is nearly always this kind |
| **Bench** | Only the built board or a part in hand can answer it. Leave it marked, and do the check below |
| **Mason** | A decision or a fact only he has. Put it in the report as a question |

Before you call something Bench, name the measurement and why no document or calculation can stand in for it. Often the exact answer needs the bench but a bound doesn't: "at most this much" can be enough to order.

For each Bench item, ask two things, since the board is about to be fixed in copper:

- **Can it be measured on this board?** The signal needs a pin, pad or test point a probe can reach.
- **What if the answer is bad?** If it would destroy something or force a new board, that is a finding now. Suggest a cheap hedge, such as an unfitted footprint or a resistor that can be swapped.

## 5. Check the part numbers

JLC places whatever the LCSC number says. A wrong number passes ERC, DRC and every review of the circuit, and a missing one lets JLC choose the part.

From `sch.py bom`, look up every LCSC number at JLC, as `kicad-schematic/references/sourcing.md` describes. **Search by the number, not by the `MPN` field.** Searching by MPN finds the right part and hides a mistyped number. Then compare what JLC lists under that number:

- The maker's part number is the one in the `MPN` field, suffix included. Suffixes change the package, the output voltage and the grade.
- The part's value, tolerance, rating, dielectric and package match the `Value` field, the README and the footprint.
- JLC can assemble it now, in the quantity wanted. Record stock, Basic or Extended, and the date. "Pre-order" is not stock.
- It isn't marked discontinued or not recommended for new designs.

Hand-soldered parts have no LCSC number. Check that each one can be identified from the README, and that its footprint fits the part Mason will buy.

## 6. Keepouts and pairs

DRC enforces the keepouts a board has. It can't know about one that is missing.

If the datasheets call for no keepouts and the board has no such nets, say that in one line and move on.

**First list the keepouts this board should have**, from the datasheets, then run `areas` and compare. Look for:

- Antennas: the module maker's clear area, on every layer, and the module's place at the board edge.
- Under crystals, inductors, switch nodes and sensors, where the datasheet says so. An inductor or module with exposed metal underneath counts.
- Mounting holes: the screw head and washer, not just the hole.
- Connectors: room for the plug, its latch and fingers, and any overhang the drawing calls for.
- High voltage: the spacing its standard asks for.
- The board edge, and any V-cut.

Each area also has to ban the right things on the right layers. One that bans only vias lets a pour through. `BANNED ... inside` lines are violations.

**For every differential pair and controlled-impedance net**, run `plane` and `pcb.py check`:

- The net is in its impedance class, and the class width and gap match the template's table for this stackup. KiCad finds pairs by name, so check the names match too.
- Where it leaves the class gap, there is a pad or part that forces it, and it is short next to the whole run.
- Unbroken GND lies under its full length. Where `plane` says nothing is there, look at the picture: a via's clearance is minor, a slot isn't.
- Length difference is within the interface's limit, polarity is right from IC to connector, and the ESD part, series resistors and termination are where the datasheet wants them.

## 7. Check the board against its schematic

- **Parity:** every parity line from `pcb.py drc` is a finding, part number differences included. The parts that get ordered come from the board's fields, so a schematic change that was never sent to the board is lost. Parity checks set to ignore in the `.kicad_pro` hide these.
- **Fills:** the saved zone fills are up to date.
- **Mask, paste and silkscreen:** look at them with `pcb.py shots BOARD OUTDIR F.Mask F.Paste F.Silkscreen`, and the B layers. Paste on every assembled pad, the exposed pad's paste broken up as its datasheet asks, and no mask over a pad that needs solder.
- **Name and revision:** `BOARD_NAME` and `BOARD_REV` are right, and agree with the README and the silkscreen.

## 8. Picture it in use

Most boards that fail on the bench pass every check above, because the fault is between this board and something else. Walk through these with the schematic open, and compare both ends of every connection:

- **Mating ends:** each connector pin by pin against what plugs into it, from that board's own files. Transmit goes to receive. Pin 1 is where the other end expects it, seen from the mating side. For boards joined by jumper wires, compare the header with the wiring table in the docs.
- **Shared rails:** the ratings of every part on the rail, on the neighboring boards too, against the highest voltage this board can put there, such as a TVS's clamping voltage.
- **Before firmware runs:** the state of every enable, gate and setting pin with the MCU in reset, unprogrammed, asleep, or not there. The hardware default has to be safe by itself.
- **Every combination of supplies:** each one alone, both together, and a signal driven into a chip that has no power. Look for two supplies on one rail, such as a programmer's and the board's own.
- **Abuse:** hot plugging, a reversed plug, a connector off by one pin, a shorted output, a motor or coil returning energy.
- **Bus needs:** pull-ups fitted once, addresses that don't clash, termination at the ends.
- **What stays on:** the current drawn when everything is off or asleep, if it runs on a battery.
- **On the bench:** pins labeled, revision on the silkscreen, a ground to clip to, and no two points side by side that a slipped probe could short with bad results.

## 9. Confirm and report

An agent's finding is a lead. Before it goes in the report, open the source it cites and check it yourself, every time for anything that would hold the order. Where two jobs disagree, such as a value the Circuit and README jobs computed differently, settle it from the datasheet. Drop what doesn't hold up, and merge duplicates.

Start with the verdict:

- **Ready to order.**
- **Ready after fixes:** list their numbers.
- **Not ready:** what has to be redesigned or decided first.

Anything in the first two groups, a part JLC can't supply, or an unanswered question that changes the circuit keeps a board from being ready. Say so even when the list is short. Waiting for a pre-order or switching to another part is Mason's choice, so give him both options and what each one costs in rework.

Then one numbered list, most serious first, so Mason can answer "fix 1, 3 and 4":

| Group | Examples |
| --- | --- |
| **Breaks the board** | Wrong connection, wrong part number, pads swapped, absolute maximum exceeded, copper too thin for its current |
| **Out of spec** | A worst case outside a limit, a pair over a slot, a missing keepout |
| **Order** | No stock, a part number that differs between board and schematic, revision mismatch |
| **README** | Wrong number, missing calculation, claim that doesn't match the board |
| **Style** | House rules |

Give each one what is wrong, where, the evidence (page, calculation, measurement or command output), and the fix. Say when a fix means rerouting.

After the list:

- **Verify marks:** a table of every one, with its answer and source, or why it needs the bench and how to measure it there.
- **Checked:** one line per area. If something was skipped or couldn't be checked, say so and why. A clean result means little without it.

Then ask which to fix.

## 10. Fix and prepare the order

Change only what Mason picked, following "Changing a schematic later" and "Changing a board later" in the other skills. In the README, replace each settled mark with its answer and source.

Then check again, because fixes break things. Rerun the affected review on the new files, then ERC and DRC with parity on the whole project. Commit when they are clean.

When nothing holds the order, update the project's own record, such as the Checked column in a breakouts table, and give Mason the **order sheet**:

- **Board:** size, layers, thickness, copper weight, stackup, smallest hole and track, and whether impedance control is needed. Take these from the board and its template README.
- **Mason's choices:** whatever no document decides, such as quantity, finish and color. Recommend one where it matters, and say why.
- **Extra cost:** anything over JLC's standard price, and the number of Extended parts.
- **Assembly:** which sides, and the parts to solder by hand.
- **Placement preview:** the polarized and multi-pin parts, and where pad 1 sits on each, to compare with JLC's preview. KiCad can't check JLC's rotations.
- **After ordering:** watch for JLC's email about substituted parts before production starts.

Mason exports and orders. Don't upload files or place an order.
