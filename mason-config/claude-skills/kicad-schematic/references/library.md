# Adding to the EDA library

When no library has a symbol, footprint or 3D model that fits, add it to the EDA repo (`ES_EDA_DIR`), not to the project. Work on the branch Mason uses for this project's parts there. If you can't tell which, ask.

| What | Where |
| --- | --- |
| Symbols | `<Vendor>/ES-EDA - <Vendor>.kicad_sym` |
| Footprints | `<Vendor>/ES-EDA - <Vendor>.pretty/` |
| 3D models | `<Vendor>/models/`, referenced as `${ES_EDA_DIR}/<Vendor>/models/...` |
| Datasheets | `<Vendor>/datasheets/` |

A new vendor also needs a row in the repo's `sym-lib-table` or `fp-lib-table`. KiCad picks those up by itself after a restart.

## Where to get them

1. KiCad's own libraries. If only the 3D model is missing, copy the footprint into the EDA repo unchanged and give the copy a model.
2. SnapEDA or Ultra Librarian. They need a sign-in, so give Mason the exact part number and ask him to download into the EDA repo's `imports/` folder, which git ignores.
3. Draw the footprint from the land pattern in the datasheet.

## Symbols

Pin numbers, names and types come from the datasheet's pin table. Types matter, because ERC works from them: supply inputs are `power_in`, regulator outputs `power_out`, open-drain outputs `open_collector`. Group pins by function, inputs left, outputs right, on the 2.54 mm grid. Fill in the Footprint, Datasheet and Description fields.

## Footprints

Run `fp.py clean` on every imported one. Ultra Librarian leaves a "Designator" text that shows up on the board, repeats its pin 1 marks, and puts the reference and value on top of the part. Then check with `sch.py fp`:

- Pad numbers, sizes, spacing and pin 1 against the datasheet's land pattern.
- Mounting type. DNP marking and the BOM depend on it.
- Exposed pad: size, via count and paste coverage as the datasheet asks.

Fix a footprint in the library, never in the copy on a board.

## 3D models

`fp.py model FILE PATH OX OY OZ RX RY RZ` sets the model and its transform, and `fp.py render` shows the result. Makers' STEP files come in any orientation, even within one series, so check each part by itself.

1. Many models have Y pointing up. Start with a rotation of -90, 0, 0. If it comes out backwards, add 180 about Z.
2. Read the top view: the body fills the outline, and pin 1, latch or notch are on the side the footprint shows.
3. Read the bottom view for through-hole parts: every pin is in the middle of its hole, and pegs are in theirs. A model can look right from above and still be off by a fraction of a millimeter.
4. Read the front and left views: it sits on the board, not in it or above it.
