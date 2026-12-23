# KiCad schematics and boards

House style for every board.

## Project names

- Write voltages in project, board and folder names with no space, using the unit or the decimal point letter: `5V`, `18V`, `3V3`, not `5 V` or `3.3 V`. Example: `TLV62569 Breakout (3V3 Buck)`.
- This is for names only. Prose in docs keeps `5 V` and `3.3 V`.

## Ground

- Use the `power:Earth` symbol for ground, with its Value changed to `GND`.
- Rename every one. The net takes the symbol's Value, so an Earth symbol left as `Earth` makes a separate net that doesn't connect to `GND`.
- Before committing, check the netlist has no net named `Earth`.

## Net labels

- Put a label along its wire, not hanging off the end. Anchor it at the wire's free end and run the text back toward the pin.
- Make the wire long enough to hold the text.
- On a vertical wire, rotate the label to run along it.
- Check that no label, wire or note collides with another.

## Board layers

- 4-layer Arkholme boards use the layer plan in the EDA repo's `_templates/JLCPCB 4-Layer/README.md`, under Layer use: signals on F.Cu and B.Cu, a GND plane on In1.Cu, power pours on In2.Cu.
- High-speed signals go on F.Cu only.

## Through-hole parts

- Mason solders every through-hole part by hand. Mark each one do-not-populate (DNP) in the schematic by default, so the assembly BOM leaves it out.
- Pin headers need no Manufacturer, MPN or LCSC fields. Mason buys them in strips and cuts them to length.

## Silkscreen

- Silkscreen only identifies things: connector names, pin labels, polarity and the board label.
- No usage notes, warnings or instructions. Those go in the board's README.

## Breakout READMEs

- No handling warnings, such as a connector that isn't keyed. It's a bench board.
- No notes on where to buy parts.

## Fiducials

Copper dots that let a pick-and-place machine's camera find the board.

- **Add them** to any board Mason might make more of.
- **Leave them off** one-time, throwaway validation boards and anything that will only be hand-assembled. That usually means test breakouts.
- If it isn't clear which kind a board is, ask.
- Use three on each side that has machine-placed parts, near the corners and as far apart as possible. Don't place them symmetrically, so a board loaded backward gets noticed.
- Use the `Mechanical:Fiducial` symbol with the `Fiducial:Fiducial_1mm_Mask2mm` footprint: 1 mm of bare copper in a 2 mm mask opening, with no solder paste.
- Keep silkscreen, traces and other copper out of the mask opening.
- Boards don't need registration pins or holes.

## Footprint fixes

- Fix a footprint in its library, never in the copy inside a `.kicad_pcb`. Then update the board from the library: Tools → Update Footprints from Library, ticking "Remove text items which are not in library footprint" when the fix removed text.
