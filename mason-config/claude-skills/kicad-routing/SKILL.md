---
name: kicad-routing
description: Route a placed KiCad board. Reads the stackup and layer roles, adds the ground and power pours first, then differential pairs, sensitive nets, supply pins and slow signals, and finishes with ground vias and a clean DRC. Use this whenever Mason asks to route a PCB, run traces, add power or ground pours, route USB or other differential pairs, size or tidy traces, ground connector tabs, or fix routing DRC errors, even if they don't say "skill" or "routing". For positioning parts, the outline or silkscreen labels, use kicad-placement.
---

# KiCad routing

Take a placed board to fully routed: power in pours, fast pairs matched over solid ground, neat traces, nothing unconnected, no DRC errors.

Route with a script that starts from the untouched board every run. Changing one path then never leaves old copper behind.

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

1. **Ground.** If Mason hasn't added it, one GND pour on all four layers, priority 0, 0.25 mm inside the board edge, with `rounded(...)` so it follows the corners. In1.Cu stays unbroken: no traces on it. Leave In2.Cu out when the power pours will cover nearly all of it, because the GND left over there is only slivers.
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
| Copper to edge at a corner | The pour has square corners on a rounded board. Use `rounded(...)` |
| Short on a new via | A stale fill re-netted it. Call `unfill()` first |
| Clearance beside a pad | Move the via or trace. Don't loosen the rule |

Then:

- `check`: pair lengths, widths and layers; odd angles; vias near SMD pads; and the filled pieces of each zone. Investigate a rail that fills as more than one piece, or an In1.Cu plane that isn't one piece.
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

If Mason asks whether the pairs are real: KiCad saves pairs as ordinary tracks and recognizes them by matching net names (`D+`/`D-` or `_P`/`_N`). `pair` uses the net class width and gap, so they don't need redoing in KiCad's pair tool.
