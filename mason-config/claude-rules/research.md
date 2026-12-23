# Research and parts

- When Mason asks what size or kind of part to use, answer from knowledge first: the spec and the search terms. Ask before browsing listings or running web searches for parts. An explicit request ("look up X") or a pasted link gets looked up directly.
- Look for a part's datasheet in the EDA repo first (`Arkholme/EDA/<Manufacturer>/datasheets/`, `_common/datasheets/` or `_datasheets/`). If it isn't there, tell Mason so it can be added, rather than fetching it from the web.
- Give specs in the units listings use, so they can be matched directly. For cameras that is FOV in degrees (usually diagonal), resolution in pixels and lens focal length.
- Pick a part's package by who assembles it:
  - **JLC assembles it:** surface mount only. Find an SMD part JLC stocks.
  - **Mason hand-solders it:** through-hole strongly preferred, from whoever has it. Digi-Key is the first pick; LCSC is often cheaper.
  - When suggesting a connector or other part, first ask whether the board's JLC BOM will place it.
- Judge JLC stock against the order size. Prototype boards are ordered in batches of 2, sometimes 5, so dozens in stock is plenty; don't flag it as low.
- Use JLC's stock quantity to judge which of several equivalent parts JLC prefers.
