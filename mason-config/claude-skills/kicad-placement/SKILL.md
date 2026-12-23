---
name: kicad-placement
description: Place the parts on a KiCad board so it can be routed. Reads the datasheets for layout rules, plans the floorplan, places every part densely on a grid, then adds the outline, board label, and silkscreen labels for pin headers and off-board connectors. Use this whenever Mason asks to place, arrange or lay out parts on a PCB, says a board was just updated from its schematic, wants a board made denser or snapped to a grid, or wants connector, header or board labels added, even if they don't say "skill" or "placement". Also use it to review an existing placement without changing it. It checks the parts, outline and labels against the datasheets and house rules, and reports what is wrong. Use that whenever Mason asks to review, validate, check, audit or sanity-check a placement or layout. For traces, pours and differential pairs, use kicad-routing. For a whole project before ordering, use kicad-project-review.
---

# KiCad placement

Take a board whose parts are loaded but not placed, and leave it ready to route: datasheet rules met, dense, on a grid, labeled, and proven routable.

The placement is a script, not hand edits. Moving one part then means changing one line and rerunning, and every check runs again.

**Reviewing a board that is already placed?** Skip to [Reviewing an existing placement](#reviewing-an-existing-placement). It checks the board against steps 1 to 5 and changes nothing.

## Tools

`scripts/pcb.py` has the commands (`dump`, `gaps`, `drc`, `check`, `copper`, `diff`, `shots`, `install`) and the `Board` class that a board script imports. Read its docstring first. Run it with KiCad's Python:

```bash
PY="/c/Program Files/KiCad/10.0/bin/python.exe"
"$PY" ~/.claude/skills/kicad-placement/scripts/pcb.py dump "Board.kicad_pcb"
```

Work in a scratch folder, never on the repo file. Make two copies there, `base/` and `work/`, each with the board's `.kicad_pcb`, `.kicad_pro`, `.kicad_dru` and every `.kicad_sch` under their original names. Net classes, project variables, DRC rules and parity all come from the files beside the board. The script loads the board from `base/` and saves to `work/`. Never change the board in `base/`; `diff` and `install` compare against it.

Run `drc` once before you change anything. Issues already there, such as footprint fields that don't match the schematic, belong in your report, not in your fixes.

## 1. Collect the rules

1. `dump` the board: parts, where each courtyard sits around its origin, pad positions, nets and net classes.
2. Read the project's docs for the board (its README, and Part notes in `part-selection.md` or similar).
3. Read the template README for the stackup and layer roles. For Arkholme boards that is `_templates/JLCPCB 4-Layer/README.md` (or 2-Layer) in the EDA repo.
4. Read the layout section, layout example, pin descriptions and typical application of each IC, crystal, connector, and protection part's datasheet. `python ~/.claude/skills/kicad-schematic/scripts/sch.py find PART` lists the EDA repo's copy. Look for an errata sheet, layout guide or hardware checklist from the maker too, and read the layout figures as images.

Write a table of every rule you find, with part, rule and source page. For each IC answer:

- Which cap belongs to which pin, and which one goes closest?
- Which nets must be short or small, and which are sensitive to noise?
- What must have no copper or traces under it?
- Which nets are differential pairs or have a controlled impedance?
- Where does the heat go, and how many vias does the exposed pad need?

If a datasheet is missing, look for it on the maker's site. If you can't get it, use general practice for that part and tell Mason which rules are general and not from a datasheet.

### Common circuits

Use this to know what to look for. The datasheet wins where it differs.

| Circuit | Placement |
| --- | --- |
| Supply pin | One cap per pin, on the same side, smallest value closest |
| Buck converter | Smallest input cap right across VIN and GND, then the bulk input caps. Inductor close to SW so the SW copper stays small. Boot cap at BOOT and SW. Feedback divider at FB, away from SW and the inductor |
| Crystal | Beside its pins, with its load caps. No other signals under or beside it |
| Bias or reference resistor | At its pin, away from clocks and switching nodes |
| USB or other fast pair | Connector, then ESD part, then IC, in a line with no crossing |
| ESD or TVS part | Between the connector and everything else, close to the connector |
| Power switch or load switch | Input cap and current-limit resistor at the pins, bulk cap at the connector it feeds |

## 2. Plan the floorplan

Place in this order: connectors, main IC, the parts its datasheet ties to it, protection and power parts, then pull-ups and straps.

- **Connectors go at the board edges**, facing so a cable can reach them.
- **Check pin order before fixing a rotation.** For each pair, follow D+ and D− from the IC through the ESD part to the connector. If they would cross, rotate or move a part. A connector with its signal pins at the board edge and the pair passing under its body is fine, and better than a crossing or a via.
- **Rotate the main IC** so its fast and high-current pins face the parts they go to.
- **Repeated blocks share one layout.** Place the first port or channel as offsets from its connector, then reuse the offsets.
- **Keep it dense.** Courtyards may touch but not overlap. Leave gaps only for a trace channel or vias you can name. When the layout is done, look for empty areas bigger than a small part and close them up.
- **Leave a strip for labels** beside edge connectors and headers: about 1.5 mm for one line of text, 3 mm for a name plus pin labels.
- **Fiducials:** check the Fiducials section of `~/.claude/rules/kicad.md` for whether this board needs them, and give them their corners before the board gets tight. If they are needed but not in the schematic, tell Mason, since they come in through it.
- **Hand-soldered through-hole parts** need room for an iron and can go on the back when the schematic or footprint puts them there. Keep the side a part is already on unless there is a reason to change it.

## 3. Pick the grid

Part centers go on a grid. Use the largest simple step that divides the fine pin pitches: 0.25 mm fits 0.5 mm and 1.25 mm pitch. Pick a metric step such as 0.25 or 0.1 mm over 0.254 mm unless every fine-pitch part is in inches. `Board.place` rejects anything off the grid.

## 4. Place

Rotation is counterclockwise with y pointing down, so a pad at `(x, y)` in `dump` lands at `(y, -x)` for 90°, `(-x, -y)` for 180° and `(-y, x)` for 270°.

```python
import os, sys
sys.path.insert(0, os.path.expanduser("~/.claude/skills/kicad-placement/scripts"))
from pcb import Board, set_text_vars

bd = Board(sys.argv[1], origin=(150, 100), grid=0.25)   # origin: the main IC's center
PLACE = {
    "U1": (0, 0, 90),
    "C1": (0.50, 5.75, 270),   # pin 5 supply
}
PORT = {"J": (0, 0, 0), "ESD": (0, -5.50, 90)}          # one port, relative to its connector
for (ox, oy), refs in [((-9.25, 16.5), {"J": "J1", "ESD": "U4"}), ((6.25, 16.5), {"J": "J2", "ESD": "U5"})]:
    for role, ref in refs.items():
        x, y, r = PORT[role]
        PLACE[ref] = (ox + x, oy + y, r)
bd.place(PLACE, back={"J4"})
bd.save(sys.argv[2])
```

`place` fails if any part is missing from the table. It hides every designator and leaves the part outlines, which is how Mason wants his boards.

Then loop until all of these hold:

- `drc` shows no courtyard or clearance errors, and no parity issues beyond the ones you started with. A missing outline is expected until step 5.
- `gaps` for every rule in your table (`U1.5=C1.1`) is as short as the parts allow. Explain any that stands out.
- `shots` looks right. Read the F.Cu image and check each rule against it.

**Prove it routes.** On a scratch copy, trace the hard parts: every pair, the crystal, each IC's supply pins and the tightest pin escapes. Run DRC on it. Fix the placement if they don't fit, then delete the trial. Tell Mason what the trial did not cover. Skip the trial only when you are fully routing the board in the same task.

## 5. Outline and labels

- **Outline:** `bd.outline(...)`, a rectangle with 1 mm corner radius, as tight as the parts and the template's copper-to-edge limit allow. Keep an outline Mason already drew.
- **Off-board connectors:** a short label for what plugs in, such as `USB_UP` or `5V OUT`. Put it in the same place relative to the connector on repeated ports. Turn it 90° when that fits better.
- **Pin headers:** label every pin, 3 characters at most (`5V`, `3V3`, `RST`, `GND`, `EN`, `PG`), each beside its pin, outside the header's outline on the board's front. When the pins run left to right, turn the labels 90°: at 2.54 mm pitch, 3-letter labels side by side run together.
- **Polarity:** a power connector needs `+` and `-` or the voltage and `GND` at its pins.
- **Text size:** the template's silkscreen minimum, usually 1.0 mm tall with a 0.15 mm stroke. Make room by moving parts, not by shrinking text.
- **Board label:** the Arkholme label from the EDA repo's `_meta/ES-Markings.pretty`, added with `bd.footprint(...)`. Put `Label - Standard` on the back in open space. If there is room on the front, offer a `Small` or `Tiny` one there. Its text comes from two project variables, so set them in the `.kicad_pro` with `set_text_vars(pro, BOARD_NAME="USB2514B Breakout", BOARD_REV="A")` in `base/` before you place it, then copy that file to `work/`. A long board name makes the label much wider than its footprint, so check the area `bd.footprint` prints against holes, pads and the board edge. It also prints an issue date if the board has one; leave that blank unless Mason asks. Keep the label's own small text as it is; the footprint is shared. DRC warns about its size, so mention that.

`bd.text` prints the area each label covers. Check every label there and in the pictures: no overlap with pads, outlines, other text or the board edge, and it is clear which pin or connector it names.

## 6. Finish

1. Run `drc`, `check`, `gaps` and `shots` on the final board, and `diff` against `base/` to confirm only what you meant to change changed.
2. Run `install` for the board, and again for the `.kicad_pro` if you set the project variables. It refuses if Mason saved that file since your base copy. When it does, take a new base and rerun the script on it; don't overwrite his work.
3. If the board or project is open in KiCad (a `~*.lck` file is beside it), tell Mason to reopen it before saving. Saving from the old window would undo your change, project variables included.
4. Commit on the board's branch, following `~/.claude/rules/git.md`.

Keep the scratch script; `kicad-routing` and later label changes start from the same coordinates.

**Report:** final size and grid, a short table of where the important parts went and why, what routing must respect (keep-outs, solid ground, vias under parts), the rules that weren't from a datasheet, and what wasn't checked. Don't change the schematic or swap pins without asking.

Don't mention old or outdated fabrication files, such as a `production` folder from an earlier revision. Mason always exports new ones right before ordering.

## Reviewing an existing placement

Hold a board placed by Mason, an earlier session or anyone else to the same standard as a new one. Its README, labels and earlier reports are claims to check, not sources. Work on a scratch copy, set up as in Tools, and don't edit the board until Mason has seen the findings.

This review covers the parts, outline and labels. If the board has tracks, or Mason asked about the whole board, run the review in `kicad-routing` too. Give one report, with a finding that fits both under the heading where its fix belongs. Neither review checks the circuit, part choices or footprint land patterns. The one in `kicad-schematic` does, so say that it hasn't been run if Mason is about to order.

1. **Settle the scope.** Read the project's docs first. Ask in one round only what is open, such as whether more of the board will be made, which decides fiducials.
2. **Write the rule table from the datasheets before you look at the layout**, as in step 1. Once you have seen where the parts sit you will write down what is there. Take reference designators and nets from the schematic with `sch.py bom` and `sch.py nets`, because `dump` also prints positions. Give each rule a way to check it: a pad pair for `gaps`, or what to look for in a picture.
3. **Run `drc`, `check`, `gaps` and `shots`.**
   - Datasheets rarely give a distance. Compare each gap with the shortest the two courtyards allow, and say when a distance is your judgment.
   - A DRC error between two pads of one part is a footprint or net fault, not a placement one. Compare that footprint with the datasheet's land pattern, and report it under Breaks the board.
   - If `check` lists nearly every part as off the grid, the board was placed on another one. Try `check BOARD 0.1` and `check BOARD 0.254`, and report only the parts off the grid it uses.
4. **Check the floorplan** against step 2 and the Common circuits table: connector direction, pair pin order, heat, keep-outs, room for hand soldering, fiducials.
5. **Check every label against the net on its pin**, from `dump`, and not against the README. Then check the outline, polarity marks, text size and board label as in step 5.
6. **Check that it routes.** On an unrouted board, trace the hard parts on a scratch copy as in step 4. On a routed one, look for detours and extra vias that a better placement would remove.

**Report** findings first, most serious first, in groups:

| Group | Examples |
| --- | --- |
| **Breaks the board** | Wrong label on a power pin, a connector that can't be plugged in, parts that collide, a footprint on the wrong side |
| **Against the datasheet** | Supply cap far from its pin, crystal beside a switching node, a pair that must cross, no room for thermal vias |
| **Assembly** | No room for an iron, fiducials missing on a board that needs them |
| **Style** | Grid, density, label position and size, visible designators |

Give each one its reference designators, what is wrong, the evidence (datasheet page, measured gap or DRC line), and the fix. Say which fixes also mean rerouting. Then list what you checked, what you skipped and why, the rules that weren't from a datasheet, and every *verify* left.

Then ask which findings to fix. Fixes follow [Changing a board later](#changing-a-board-later), and change only what Mason picked.

## Changing a board later

Once a board has been edited in KiCad, or when there is no script for it, the board file is the source. Rerunning an old script would throw that work away. Take a fresh `base/` from the repo and write a short script that changes only what was asked:

```python
bd = Board(sys.argv[1], origin=(133.5, 90), grid=0.25)
bd.parts["C3"].SetPosition(bd.v(0.25, -3.0))            # SetOrientationDegrees(90) turns it
for t in [t for t in bd.b.GetTracks() if t.GetNetname() == "Net-(U1-CPA)"]:
    bd.b.Remove(t)                                      # old copper stays behind when a part moves
bd.save(sys.argv[2])
```

Don't use `place` here. It needs every part in its table and hides designators. On a routed board, call `bd.unfill()` first, and reroute each net you disturbed as `kicad-routing` does. Finish as in step 6, and confirm with `diff` that nothing else moved.
