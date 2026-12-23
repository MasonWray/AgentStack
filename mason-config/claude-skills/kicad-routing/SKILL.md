---
name: kicad-routing
description: Route a placed KiCad board. Reads the stackup and layer roles, adds the ground and power pours first, then differential pairs, sensitive nets, supply pins and slow signals, and finishes with ground vias and a clean DRC. Use this whenever Mason asks to route a PCB, run traces, add power or ground pours, route USB or other differential pairs, size or tidy traces, ground connector tabs, or fix routing DRC errors, even if they don't say "skill" or "routing". Also use it to review existing routing without changing it. It checks rail widths against their currents, pairs, planes, vias, pours and design rules, and reports what is wrong. Use that whenever Mason asks to review, validate, check, audit or sanity-check routing, traces or pours. For positioning parts, the outline or silkscreen labels, use kicad-placement. For a whole project before ordering, use kicad-project-review.
---

# KiCad routing

Take a placed board to fully routed: power in pours, fast pairs matched over solid ground, neat traces, nothing unconnected, no DRC errors.

Route with a script that starts from the untouched board every run. Changing one path then never leaves old copper behind.

**Reviewing a board that is already routed?** Skip to [Reviewing existing routing](#reviewing-existing-routing). It checks the copper against steps 1 to 4 and changes nothing.

## Tools

The shared script is `~/.claude/skills/kicad-placement/scripts/pcb.py`. Read its docstring, and the Tools section of `kicad-placement/SKILL.md` for the scratch folder setup. The `Board` methods for routing are `track`, `via`, `pair`, `pour` and `unfill`.

## 1. Read the rules

1. **Stackup and layer roles:** the template README. For Arkholme boards that is `_templates/JLCPCB 4-Layer/README.md` (or 2-Layer) in the EDA repo. It gives each layer's job, the impedance widths, the via size and the zone defaults.
2. **This board:** `dump` shows net classes, which nets are in them, and existing zones. Read the `.kicad_dru` too. If a pair that needs a controlled impedance isn't in an impedance class, stop and tell Mason; the class is set in the schematic.
3. **Datasheet layout rules:** use the table from placement if there is one. Otherwise collect it as `kicad-placement` step 1 describes.
4. **Copper Mason already drew:** list his tracks and zones. Keep them by default. Change or remove one only for a reason, and report each one you touch.

If the placement itself blocks a clean route, say so and propose the move. Don't route around a bad placement with extra vias.

## 2. Size the copper

| Net | Width |
| --- | --- |
| Signals | The net class default, usually 0.2 mm |
| Controlled impedance | Exactly the class width and gap |
| Supply pin to its cap | Pad width, up to about 0.3 mm |
| Rails and high-current paths | A pour |
| Anything else | Wider only when current, voltage drop or heat needs it |

For currents above a few hundred milliamps, work it out. For a 10 °C rise by the IPC-2221 formula, 1 mm of 1 oz outer copper carries about 2.4 A, 1 mm of 0.5 oz inner copper about 0.65 A, and one 0.45/0.2 mm via roughly 0.5 to 1 A. Use the worst-case current from the schematic or datasheet, and use several vias wherever a rail changes layer. Put the current and the width you chose for each rail in the report.

## 3. Route in this order

Start the script with `bd.unfill()`. A via added inside an old GND fill silently becomes a GND via.

1. **Ground.** If Mason hasn't added it, one GND pour on all four layers, priority 0: `bd.pour("GND", "F In1 In2 B", "GND", priority=0)`. A pour that covers the whole board is a plain four-point rectangle about 1 mm past the board edges, which is what `pour` draws when you give it no points. The zone fill cuts it back to the board and rounds the corners. Never trace the board outline or its corners with points. Run a power pour that reaches the board edge past it the same way. In1.Cu stays unbroken: no traces on it. Leave In2.Cu out when the power pours will cover nearly all of it, because the GND left over there is only slivers.
2. **Power pours**, priority 1 or higher.
   - One pour per rail on In2.Cu, under the parts that use it.
   - Local F.Cu pours for high-current paths: connector to switch, switch to bulk cap and output.
   - For a buck converter: wide, short F.Cu pours for input, SW and output. Keep the SW pour small, on F.Cu only.
   - Don't run a B.Cu signal across the gap between two In2.Cu pours. If a trace has to go that way, move the gap, not the trace.
3. **Differential pairs**, F.Cu only, no vias.
   - Draw one center path and use `bd.pair(left, right, center, width, gap)`. Both sides then keep the class width and gap through every bend.
   - Run straight through the ESD part's pads, with no stubs. Spread the pair only where pads force it, and evenly on both sides.
   - Match lengths inside each pair to the limit in the datasheet or layout guide.
   - Keep pours back from the pair when the impedance width assumes no copper beside it. This rule in the `.kicad_dru` does it:

     ```text
     (rule "USB pour setback"
     	(constraint clearance (min 0.5mm))
     	(condition "A.Type == 'Zone' && B.hasNetclass('90R Diff')"))
     ```

4. **Sensitive nets:** crystal, bias resistor, feedback, filter pins. Short, F.Cu, nothing beside or under them. Take a feedback sense line from the output cap and keep it away from the SW node and inductor.
5. **Supply pins:** pin, then cap, then via to the rail. The via goes on the far side of the cap from the pin.
6. **Slow signals.** F.Cu where there's a clear path, otherwise B.Cu. Run B.Cu groups as parallel lines with even spacing.
7. **Ground vias.** Every GND pad gets one close by. Exposed pads get the count the datasheet asks for; add vias if the footprint has fewer. They need solid copper, not thermal spokes. Vias built into the footprint count as through-hole pads, and only the JLCPCB template's last rule keeps them solid. Boards made before 2026-12-16 may not have it. If the `.kicad_dru` lacks this rule, propose adding it at the end:

   ```text
   (rule "Zone connection: solid on thermal vias"
   	(constraint zone_connection solid)
   	(condition "A.Type == 'Pad' && A.Pad_Type == 'Through-hole' && A.Hole_Size_X < 0.5mm"))
   ```

   Then stitch the outer pours to In1.Cu along pairs, beside layer changes and along the board edge.

### Pour settings

Mason's defaults for every copper pour. `bd.pour` sets them. If you make a zone any other way, set them yourself.

| Setting | Value |
| --- | --- |
| Clearance | 0.16 mm |
| Minimum width | 0.16 mm |
| Pad connections | Reliefs for PTH |
| Thermal relief gap | 0.5 mm |
| Thermal spoke width | 0.5 mm |
| Corner smoothing | Chamfer, 0.25 mm |
| Remove islands | Always |

### Neatness

- Only 45° and 90° segments. `check` lists any other angle.
- Leave pads straight out from their end, not from a corner.
- Repeated ports or channels get the same routing, from one loop in the script.
- Fan-outs start in pin order, so traces don't cross.
- Keep vias out of small SMD pads. Keep them out from under silkscreen labels too, unless a datasheet rule, a pair or a rail needs one there; optional stitching goes elsewhere.

## 4. Check and fix

Each run: save to scratch, then `drc --refill`, which fills the zones and saves them. Repeat until it shows 0 unconnected, no errors, and no parity issues beyond the ones the board started with. Usual causes:

| DRC says | Fix |
| --- | --- |
| Starved thermal | The pour reaches a through-hole pad from one side. Extend it around the pad |
| Copper to edge, short by about 0.003 mm at a corner | The outline is one rounded rectangle, which KiCad 10 fills slightly too close to. Redraw the same outline as lines and arcs, as `bd.outline` does. Don't pull the pour in |
| Short on a new via | A stale fill re-netted it. Call `unfill()` first |
| Clearance beside a pad | Move the via or trace. Don't loosen the rule |

Then:

- `check`: pair lengths, widths and layers; odd angles; vias near SMD pads; and the filled pieces of each zone. It lists the pads and vias on each piece. Investigate a FLOATING piece, a rail that fills as more than one piece, or an In1.Cu plane that isn't one piece.
- `shots`: read the pictures of every copper layer. The `.nets.png` ones color each net, so use them to judge pours. Look for planes cut into strips by a row of vias, pours squeezed thin where they carry current, and anything untidy.
- `diff` against `base/`: no parts moved unless you meant it.

Finish as `kicad-placement` step 6 does: `install`, tell Mason to reopen the board if KiCad has it open, commit. Run `install` for any other file you changed too, such as the `.kicad_dru`.

## Connector mounting tabs

Metal tabs with no net are soldered down but floating. Grounding them adds holding copper and is usually worth doing. It needs a schematic change (the `Connector_Generic_MountingPin` symbol with its MP pin on GND), so offer it and wait for a yes. Then run ERC, and compare the netlist before and after to show that only the tabs changed.

## Report

- A table of which rail is poured where, and of trace widths by use.
- Each pair's lengths, mismatch, layer and via count.
- Every change to copper Mason drew, and any new design rule.
- What wasn't checked. DRC doesn't prove impedance, current capacity or heat, so say if those weren't simulated or measured.

Don't mention old or outdated fabrication files, such as a `production` folder from an earlier revision. Mason always exports new ones right before ordering.

If Mason asks whether the pairs are real: KiCad saves pairs as ordinary tracks and recognizes them by matching net names (`D+`/`D-` or `_P`/`_N`). `pair` uses the net class width and gap, so they don't need redoing in KiCad's pair tool.

## Reviewing existing routing

Hold copper drawn by Mason, an earlier session or anyone else to the same standard as new copper. A clean DRC is one input, not the verdict: it can't see a rail too thin for its current or a pair on the wrong layer. Work on a scratch copy and don't edit the board until Mason has seen the findings.

This review covers copper. If Mason asked about the whole board, run the review in `kicad-placement` first and give one report, as it describes.

1. **Settle the scope.** Read the project's docs first. Ask in one round only what is open, such as the current on a rail that no doc or datasheet gives. Never fill one in with a guess.
2. **Write the copper table before you look at the tracks**, from the datasheets, schematic and template, as in steps 1 and 2. Once you have seen the copper you will write down what is there. For each rail: worst-case current, width or pour, and vias per layer change. For each pair and sensitive net: class, layer, length limit, and what to keep away from it. For each exposed pad: its net, via count and the heat it has to carry.
3. **Check the rules before you trust DRC.** Compare the `.kicad_dru`, and `rules`, `rule_severities` and `drc_exclusions` in the `.kicad_pro`, with the template. Report a missing or loosened rule, and every exclusion. KiCad itself ignores `footprint_filters_mismatch`, `footprint_type_mismatch`, `missing_courtyard`, `track_not_centered_on_via` and `tuning_profile_track_geometries`, so report any other ignored check. A board older than the template differs everywhere. Report that once, then judge each DRC error against the template's limits.
4. **Run `check` and `drc`, then `drc --refill`, then `check` again.** If a zone's area or piece count changes, the saved fills are out of date. Report it, since the board needs a refill and a save in KiCad before it is exported. For a zone in several pieces, `check` lists the pads and vias each one touches. Look for a FLOATING piece, and for a ground or supply pad cut off from the pins it serves except through vias.
5. **Compare `copper` with your table**, net by net. It lists each net's track widths, layers, vias and zones, then each zone's settings against [Pour settings](#pour-settings). Track width says nothing about a pour, so find the narrowest place the current crosses in the `.nets.png` pictures and measure it there. `shots` prints their scale.
6. **Read `shots`** for what no command reports:
   - In1.Cu unbroken under every fast signal, and no B.Cu signal across a gap between In2.Cu pours.
   - Each supply runs pin, then cap, then via.
   - Every GND pad has a via close by, and exposed pads have enough.
   - Feedback and crystal traces stay away from switching copper.
   - The points under Neatness.

**Report** findings first, most serious first, in groups:

| Group | Examples |
| --- | --- |
| **Breaks the board** | Unconnected net, short, exposed pad on no net, spacing under JLC's limit, copper too thin for its current |
| **Out of spec** | Pair off its class width or over its length limit, a slot in the plane under a fast signal, feedback beside the SW node, too few thermal vias |
| **Rules and fills** | Missing design rule, DRC exclusion, out-of-date zone fill |
| **Style** | Odd angles, uneven spacing, pour settings, floating connector tabs |

Give each one its net and position, what is wrong, the evidence (datasheet page, calculation, measured value or DRC line), and the fix. If the cause is the placement or the schematic, say so and propose the change there instead of a workaround in copper. Then list what you checked, what you skipped and why, every *verify* left, and what DRC can't prove, as under Report above.

Then ask which findings to fix. Fixes follow Changing a board later in `kicad-placement/SKILL.md`: keep all other copper, change only what Mason picked, then run step 4.
