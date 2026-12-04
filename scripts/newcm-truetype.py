# A TrueType build of a New Computer Modern text face, for `scripts/typst-fonts.mjs`, which
# calls it once a face (fonts/INVARIANTS §"New Computer Modern's text faces are TrueType").
# Typst ships the faces with CFF outlines, which Word does not embed. The outlines become
# quadratic within one font unit by cu2qu, and the tables that describe outlines follow them.
# The glyph order, cmap, advance widths, OS/2 and the layout tables stay the original's, so
# GPOS, GSUB and MATH still point at the same glyphs and Typst sets the same lines. The family is named "New Computer Modern" in the name
# table, the name Typst gives the original by its PostScript name, which is kept, so the build
# sets as the original does and a Word file names the face it embeds. The version and
# description records say the face was converted.
#
#   python3 scripts/newcm-truetype.py <in.otf> <out.ttf> <typst-assets version>
#   python3 scripts/newcm-truetype.py --check
#
# Needs fontTools at exactly FONTTOOLS, since another release can draw other curves; `--check`
# says whether it is there and converts nothing.

import sys

import fontTools
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont, newTable

FONTTOOLS = "4.60.2"
FAMILY = "New Computer Modern"
MAX_ERR = 1.0

if fontTools.version != FONTTOOLS:
    sys.exit(f"newcm-truetype: needs fontTools {FONTTOOLS}, found {fontTools.version}")
if sys.argv[1:] == ["--check"]:
    sys.exit()

source, target, assets = sys.argv[1:4]
font = TTFont(source, recalcTimestamp=False)
if font.sfntVersion != "OTTO" or "CFF " not in font:
    sys.exit(f"newcm-truetype: {source} has no CFF outlines")

order = font.getGlyphOrder()
glyphs = font.getGlyphSet()
quadratic = {}
for name in order:
    pen = TTGlyphPen(glyphs)
    glyphs[name].draw(Cu2QuPen(pen, MAX_ERR, reverse_direction=True))
    quadratic[name] = pen.glyph()

font["loca"] = newTable("loca")
font["glyf"] = glyf = newTable("glyf")
glyf.glyphOrder = order
glyf.glyphs = quadratic
del font["CFF "]
glyf.compile(font)

hmtx = font["hmtx"]
for name, glyph in glyf.glyphs.items():
    hmtx[name] = (hmtx[name][0], getattr(glyph, "xMin", 0))

font["maxp"] = maxp = newTable("maxp")
maxp.tableVersion = 0x00010000
maxp.maxZones = 1
for field in (
    "maxTwilightPoints",
    "maxStorage",
    "maxFunctionDefs",
    "maxInstructionDefs",
    "maxStackElements",
    "maxSizeOfInstructions",
    "maxComponentElements",
):
    setattr(maxp, field, 0)

post = font["post"]
post.formatType = 2.0
post.extraNames = []
post.mapping = {}
post.glyphOrder = order
font.sfntVersion = "\0\1\0\0"

names = font["name"]
postscript = names.getDebugName(6)
style = {"Regular": "Regular", "Bold": "Bold", "Italic": "Italic", "BoldItalic": "Bold Italic"}[
    postscript.split("-", 1)[1]
]
version = names.getDebugName(5)
names.names = [r for r in names.names if r.platformID == 3 and r.nameID not in (16, 17, 18)]
names.setName(FAMILY, 1, 3, 1, 0x409)
names.setName(style, 2, 3, 1, 0x409)
names.setName(f"{FAMILY} {style}", 4, 3, 1, 0x409)
names.setName(f"{version}; TrueType", 5, 3, 1, 0x409)
names.setName(f"{postscript};{version.split()[-1]};TrueType", 3, 3, 1, 0x409)
names.setName(
    f"TrueType build of {postscript}.otf from typst-assets {assets}: its CFF outlines "
    f"converted to quadratic ones within {MAX_ERR:g} font unit by fontTools {FONTTOOLS} "
    "cu2qu, its glyph order, advance widths and layout tables the original's.",
    10,
    3,
    1,
    0x409,
)

font.save(target)
