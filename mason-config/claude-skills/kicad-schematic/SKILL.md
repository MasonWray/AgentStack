---
name: kicad-schematic
description: Design and draw a KiCad schematic around a given part. Finds and reads the datasheet, makes the project from an EDA template if there isn't one, works out every value, picks real parts from the supplier Mason names, draws the sheets, checks every net, and writes the calculations into a README in the project folder. Use this whenever Mason names a chip, module or part number and wants a schematic, circuit, breakout or test board for it, asks to start the next breakout, asks to add a part or circuit to a KiCad schematic, or asks to calculate or source the resistors, capacitors, inductor or other support parts around a chip, even if they don't say "skill" or "schematic". Also use it to review an existing schematic without redrawing it: checks every net against the datasheet, recomputes the values, checks the parts and footprints, and reports what is wrong. Use that whenever Mason asks to review, validate, check, audit or sanity-check a schematic or circuit. For a whole project before ordering use kicad-project-review, for positioning parts on the board kicad-placement, and for traces kicad-routing.
---

# KiCad schematic

Take a part and a purpose, and leave a schematic that is ready for layout: every value traced to the datasheet and the project's requirements, every part real and in stock, every net checked, and the reasoning written down where Mason can review it.

A mistake here costs a board order, and most of them pass ERC: a wrong divider, a capacitor that loses most of its value at its working voltage, a footprint with swapped pads. So work from the datasheet rather than memory, and check against something other than your own drawing.

**Reviewing a schematic that already exists?** Skip to [Reviewing an existing schematic](#reviewing-an-existing-schematic). It runs the same checks as steps 2 to 6, on someone else's drawing, and changes nothing.

## Tools

`scripts/sch.py` has the commands (`find`, `sym`, `fp`, `pages`, `new`, `check`, `nets`, `diff`, `bom`, `shots`, `install`) and the `Project` class that a sheet script imports. `scripts/fp.py` tidies imported footprints and lines up 3D models. Read both docstrings first.

```bash
python ~/.claude/skills/kicad-schematic/scripts/sch.py find LMR38020
```

Work in a scratch folder and `install` the result, so a half-finished sheet never lands in the repo. The sheet script, the calculation script and `expect.txt` stay in scratch; what they show goes in the README.

## 1. Settle the job

Find out what you can before asking:

- `find PART` lists the EDA repo's datasheet, symbol and footprint for it. Search on the base part number, without package and reel suffixes.
- Look for an existing project for the part. Some repos keep blank ones ready in their breakouts folder.
- Read the project's docs for what this circuit has to do: its README, power budget, part selection and part notes, and the rules in its CLAUDE.md. Look at one finished board in the same project for its conventions.

Then ask Mason what is still open, in one `AskUserQuestion` round:

| Question | When to ask |
| --- | --- |
| **Where the parts come from:** JLC assembly, LCSC, DigiKey, on-hand stock, or a mix | Every time, unless he already said |
| **Template** for a new project, from the EDA repo's `_templates/` | When he didn't name one and the project's other boards don't all use the same one |
| **Design choices** the datasheet leaves open and the docs don't settle: switching frequency, output voltage, what an enable or mode pin does, connector types | When the answer changes the circuit. Give the tradeoff and a recommendation |
| **Missing requirements:** load current, input range | When no document has them. Never fill one in with a guess |

Read enough of the datasheet first that the design questions are good ones. Don't ask about things the datasheet or the docs decide.

**New project:** `new "JLCPCB 4-Layer" "path/PART Breakout (Function)"` copies the template's files under the folder's name. Name it as `~/.claude/rules/kicad.md` says. Create the branch, named as `~/.claude/rules/git.md` says, before the first file goes in.

## 2. Read the datasheet

Use the EDA repo's copy, in `<Vendor>/datasheets/`. If there isn't one, get it from the maker's own site, check that the part number and package match, and say where it came from. Offer to add it to the EDA repo. If a web PDF comes back unreadable, save the file and read that.

`pdftotext -layout` makes it searchable, but it garbles figures and some tables. Read the pinout, typical application, block diagram and any graph you take a number from as images, made with `pages`. Look for an errata sheet, a hardware checklist, and the evaluation board's schematic too.

Write down, with the section, table or equation number for each:

- Every pin: what it does, what it connects to here, and what the datasheet says to do with it when unused. Include the exposed pad.
- Absolute maximums and recommended operating ranges, against what this board will really apply, startup and faults included.
- Every external part it needs, with its value, rating, tolerance and dielectric.
- Every formula for a value, with the minimum, typical and maximum of each constant in it.
- The exact variant. Suffixes change the output voltage, the pinout, or whether a feature exists.

## 3. Work out the values

Do the arithmetic in a script, not in your head, and keep its output for the README. For each value: the formula and its source, the numbers put in, the ideal result, the standard value chosen, and what the circuit then does, at typical and at worst case over tolerance and temperature.

If the datasheet has a worked design close to yours, start from its values and check that they fit. Where you depart from it, say why.

| Circuit | Work out |
| --- | --- |
| Feedback or sense divider | Output at nominal, over the reference's range, and with the resistors at their limits. Divider current |
| Enable or undervoltage divider | Turn-on and turn-off voltage over the threshold range, the pin's voltage at maximum input |
| Buck or boost inductor | Ripple and peak current at the lowest and highest input. Saturation above the IC's maximum current limit, not just the load. Heating at full load |
| Ceramic capacitors | Effective capacitance at the working voltage, from the maker's DC bias data for that exact part, less tolerance. Compare with the datasheet's minimum, and check whether it gives that as a rated or an effective value |
| Input capacitors | Ripple current and voltage rating |
| Input on a cable or connector | Ringing when a live supply is plugged in. A ceramic capacitor alone can take the pin to twice the supply, so check the peak against **the IC's absolute maximum**, not just the capacitor's rating. An electrolytic's resistance damps it; a TVS clamps it |
| Output capacitance | Any maximum for startup and stability, counting the capacitance of everything the rail feeds |
| Linear regulator | Dropout at worst-case load, heat against the package's thermal resistance, the output capacitor's allowed ESR range |
| Load switch or power mux | Current limit over its tolerance, heat, inrush into the output capacitors at startup, and reverse current. For a mux, also the switchover threshold over tolerance, how far the output dips while it switches, the surge when the new source is higher, and whether it can chatter near the threshold |
| Crystal | Load capacitors from the crystal's load capacitance and the stray estimate, drive level, ESR limit |
| Pull-ups, straps and open-drain pins | Logic levels at both ends, sink current, the state at power-up before firmware runs |
| LED, gate or bus resistors | Current or edge rate at the limits, and power in the resistor |

Mark anything you couldn't check against a real source as *verify*. Then try to clear each one before you finish, because a *verify* left behind is a job handed to Mason.

## 4. Choose the parts

Read `references/sourcing.md` for how to check stock at each supplier. In short:

- **Choose from what the named source has in stock now**, in a quantity that covers the build with room to spare. His answer to the sourcing question is the go-ahead to look parts up there.
- **Assembled parts are surface mount.** Anything through-hole is soldered by Mason and bought from Digi-Key, as `~/.claude/rules/research.md` says.
- Reuse values and part numbers already on the board, or on the project's other boards, when they fit. Fewer different parts means fewer feeders and less stock.
- Prefer parts whose maker publishes the data you need. A capacitor without a DC bias curve can't be checked.
- Check the rating that matters on the part's own datasheet, not the supplier's summary line.

Each part gets `Manufacturer`, `MPN`, and for JLC or LCSC parts, `LCSC`. JLC's BOM import matches on that last one. Pin headers get none of them.

Every part then needs a symbol, a footprint and a 3D model. `find` the symbol, then `sym` names its footprint, which often has a package name instead of the part number, and `fp` shows its pads. Use the EDA repo's version first, then KiCad's.

**Check each footprint against the land pattern in the part's datasheet**, pad by pad and pin 1 included, even when the name matches. You can skip KiCad's standard chip resistor and capacitor sizes, and footprints already checked for another board. Say which ones you skipped. When something is missing or wrong, follow `references/library.md`.

## 5. Draw it

Write two files in the scratch folder.

**First, `expect.txt`:** every net and the pins on it, written from the datasheet notes before you draw. It is what the drawing gets checked against, so never copy it from the drawing.

```text
# NAME: pins
VIN: U1.3 C1.1 R1.1 J1.1
FB:  U1.5 R4.2 R5.1
```

**Then the sheet script:**

```python
import os, sys
sys.path.insert(0, os.path.expanduser("~/.claude/skills/kicad-schematic/scripts"))
from sch import Project

R0603 = "Resistor_SMD:R_0603_1608Metric"
p = Project("LMR38020 Breakout (5V Buck)", "2026-12-17")
buck, pin = p.root.sheet("5V Buck", 114.3, 55.88, 25.4, left=["24V:input", "EN:input"], right=["5V:output"])
p.root.net(pin["EN"], "EN", "left")                        # stub with its label lying along it

u = buck.symbol("ES-EDA - Texas Instruments:LMR38020SDDA", "U1", x=129.54, y=76.2,
                fields={"Manufacturer": "Texas Instruments", "MPN": "LMR38020SDDAR", "LCSC": "C3192337"})
r = buck.symbol("Device:R_Small_US", "R3", "64.9k 1%", 114.3, 96.52, side="right", footprint_id=R0603,
                fields={"Manufacturer": "UNI-ROYAL", "MPN": "0603WAF6492T5E", "LCSC": "C14891"})
buck.wire(u["RT/SYNC"], (114.3, u["RT/SYNC"][1]), r["1"])  # pins by number, or by name when only one pin has it
buck.gnd(r["2"])
p.save(sys.argv[1])
```

Junction dots appear by themselves. Through-hole footprints come out marked DNP.

How Mason likes his sheets:

- **The circuit goes on a sub-sheet** on a breakout, so it can be copied into the main board. Connectors, the breadboard header, power symbols and power flags stay on the top sheet.
- **Symbols:** `Device:R_Small_US`, `C_Small`, `C_Polarized_Small` and `L_Small`. Inputs on the left, outputs on the right.
- **Small circuit:** direct wires, with each support part beside its pin and the groups pulled in close. **Big IC:** short labeled stubs on its pins, with the support parts in tidy groups around it. Don't run long wires across the sheet.
- **Upright parts** get `side="right"`. Parts lying on their side get `side="split"`. Leave 15 to 18 mm between upright parts with long values.
- **Notes on the sheet** are a line or two at most, only where a reader would otherwise go wrong. Calculations and reasons go in the README.
- **Unused pins** get what the datasheet says, or `nc()`. Put `PWR_FLAG` on rails that only a connector feeds.
- **Differential and impedance-controlled nets** are named `X+`/`X-` or `X_P`/`X_N` and get `net_class="90R Diff"` or whichever class the `.kicad_pro` defines. Routing depends on it.
- **Fiducials:** when the Fiducials section of `~/.claude/rules/kicad.md` says the board needs them, put `FID1` to `FID3` on the top sheet.

On a breakout, add what makes it testable: every rail and control signal on the header, and a way to switch the part off.

## 6. Check it

Loop until all of these hold:

- `check`: ERC is clean, and every other line it prints is fixed or explained. Fix ERC errors at their cause; don't exclude them.
- `nets SCH expect.txt`: all nets match, and only the pins you meant to leave open are unconnected.
- `shots`: read every sheet's picture, zoomed in where it is dense. `check` finds text collisions, but not a sheet that is hard to follow.
- `bom`: values, ratings and part numbers agree with the calculations.

**Then get a second reading.** Give a fresh agent the datasheet's path, the requirements, and the `nets` and `bom` output. Leave out your notes and reasoning, and ask it to find what is wrong, pin by pin. Check each thing it finds against the datasheet yourself before you act on it. Skip this only for a trivial circuit.

## 7. Write the README

`README.md` in the project folder, so every choice can be reviewed later without redoing it.

1. One or two sentences: what the board is for.
2. **Requirements:** a table of each one, its value, and its source (a doc, linked, or "Mason" and the date).
3. **Calculations:** a section per function, with the reference designators in the heading. Formula with its equation number, numbers put in, result, chosen value, then a table of nominal and worst cases. Name the datasheet and its revision once at the top.
4. **Part checks:** the rating each important part needs, against what it has.
5. **Board:** connector pinouts, how to use the header, what is DNP, and what isn't decided yet.

Only what someone needs to check or change the design. No history, no option comparisons.

## 8. Finish

1. `install` each sheet and the README. If a schematic already existed, pass the base copy you started from, and `diff` old against new to confirm that only what you meant to change changed.
2. Run `check` and `nets` once more on the installed copy.
3. Update what the project's own rules call for, such as the breakouts table or part selection.
4. Commit on the branch. New library parts are a separate commit in the EDA repo, on its own branch.

**Report:** what it does and its key numbers, anything that departs from the datasheet, the parts with stock and the date you checked, every *verify* left, and what Mason does next: look it over, then Update PCB from Schematic, then kicad-placement.

## Reviewing an existing schematic

Hold a schematic drawn by Mason, an earlier session or anyone else to the same standard as a new one. Treat it as an untrusted drawing: its README, notes and values are claims to check, not sources. Don't edit anything until Mason has seen the findings.

1. **Settle the scope.** Find the project, its docs and requirements as in step 1. Ask in one round only what is open: what the circuit must do if no doc says, whether to check stock (and at which supplier, since that needs his go-ahead), and whether to review the whole board or one sheet.
2. **Read the datasheets** for every IC, module and part with a pinout that matters, as in step 2.
3. **Write `expect.txt` from the datasheets and requirements before you look at the drawn nets.** Once you have read the netlist you will write down what is there. Use the drawing's reference designators, which you can take from `bom`; it lists parts, not nets. Then run `nets SCH expect.txt`. Each `WRONG` or `NOT EXPECTED` line is either a fault in the schematic or a mistake in `expect.txt`; settle which against the datasheet, not by picking the drawing.
4. **Recompute every value** in a script, from the datasheet, using step 3's table. Compare the result with the value drawn and with any number the README gives.
5. **Check the parts** from `bom`: each rating that matters against the part's own datasheet, and each footprint against its land pattern, as in step 4. Check stock only if Mason said to.
6. **Run `check` and `shots`.** Hold the sheets to `~/.claude/rules/kicad.md` and to how Mason likes his sheets in step 5. Missing fields or DNP marks belong here too.
7. **Get a second reading** as in step 6, unless the circuit is trivial.

**Report** findings first, most serious first, in groups:

| Group | Examples |
| --- | --- |
| **Breaks the board** | Wrong or missing connection, absolute maximum exceeded, footprint pads swapped, wrong variant |
| **Out of spec** | A worst case outside the datasheet's range, a ceramic below its minimum after DC bias, a part under its rating |
| **Parts** | No part number, out of stock, through-hole not DNP, no 3D model |
| **Style** | House rules and sheet layout |

Give each one its reference designators, what is wrong, the evidence (datasheet section, table or equation, or the calculation), and the fix. Then list what you checked, what you skipped and why, and every *verify* left. Say so if there is no README with the calculations.

Then ask which findings to fix. Fixes follow [Changing a schematic later](#changing-a-schematic-later), and change only what Mason picked.

## Changing a schematic later

Once Mason has edited a schematic in KiCad, the file is the source and your script is out of date. Rerunning it would throw away his work. Make later changes as small edits to the file itself, then `diff` against the version in git.

Before you edit, look for a `~*.lck` file beside it. That means KiCad has it open, and saving there would undo your change, so ask him to close it first or to reopen it after. Never edit the `.kicad_pcb` from here; it catches up through Update PCB from Schematic.
