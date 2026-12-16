# Map glyphs

The map's label glyphs, in the app's own face. Generated from a font file,
not hand-edited.

- Source: `public/fonts/familjen-grotesk-latin-wght-normal.woff2` (a variable
  face, weights 400 to 700).
- License: Familjen Grotesk is under the SIL Open Font License 1.1
  (`public/fonts/LICENSE-familjen-grotesk.txt`). These glyph files are made
  from it and carry the same license.
- Stacks: `Familjen Grotesk Regular` (weight 400) and `Familjen Grotesk Medium`
  (weight 500). The map style names them (`src/map/style.ts`,
  `MAP_FONT_STACKS`) and reads them from `/map/glyphs/{fontstack}/{range}.pbf`.
- Ranges: `0-255` (Basic Latin, Latin-1), `256-511` (Latin Extended-A),
  `512-767` (Latin Extended-B) and `8192-8447` (General Punctuation: dashes,
  curly quotes, ellipsis). A character the face does not carry is left out;
  MapLibre then draws nothing for it.
- Tool: MapLibre's font-maker (github.com/maplibre/font-maker), which turns a
  font into MapLibre's signed-distance-field glyph ranges.

To add a range or a weight, run the font-maker on the same font file with the
weight set, and keep the folder names above.
