"""Redact the phone number and two unconfirmed claims from the source résumé
and write public/roy-elia-resume.pdf.

Every change is an edit of the page's content stream, so the rest of each line
keeps its original Latin Modern glyphs and position. (The embedded fonts are
subsets with no Unicode map, so text cannot be set again in them.) Each edit
must match exactly once, or the script refuses to write the PDF.
"""
import os
import re
import sys

import pymupdf as fitz

SRC = os.path.expanduser("~/Desktop/Career & Job Search/Roy_Elia_Resume_Shopify.pdf")
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "roy-elia-resume.pdf")
PHONE = re.compile(r"\+1 \(\d{3}\) \d{3}-\d{4}")

# Header: "Montréal, QC | <phone> | casadilumo.com" -> "Montréal, QC | casadilumo.com",
# kept centred on the original line centre (x 305.6397). Measured from the source:
# the left run spans x 180.7524-253.5161, the word gap is 3.6327 and
# "casadilumo.com" is 75.2073 wide, so the new line starts at x 229.83785:
# the left run moves right by 49.08545 and the site name left by 49.0854.
# Coordinates in the stream are offset by the page's "72 ... cm".
SITE_DX = -49.0854
HEADER_EDITS = [
    (rb"/F3 10\.909088 Tf -68\.54627 -13\.5492 Td", b"/F3 10.909088 Tf -19.46082 -13.5492 Td",
     "header: shift 'Montréal, QC |' right"),
    (rb"BT /F3 10\.909088 Tf 185\.14877 19\.92102 Td\[[^\]]*\]TJ ET ", b"", "header: the phone number"),
    (rb"BT /F3 10\.909088 Tf 276\.6542 19\.92102 Td\[<0025>\]TJ ET ", b"", "header: the second '|'"),
    (rb"BT /F3 10\.909088 Tf 283\.31965 19\.92102 Td", b"BT /F3 10.909088 Tf 234.23425 19.92102 Td",
     "header: move 'casadilumo.com' left"),
    (rb"283\.31965 18\.40633 m 358\.52691 18\.40633 l", b"234.23425 18.40633 m 309.44151 18.40633 l",
     "header: move its underline"),
]

# Unconfirmed claims: (old bytes, new bytes, what it removes). Glyph ids are the
# PDF's Identity-H codes.
CLAIM_EDITS = [
    # Casa bullet: "every landing page, 3D product graphics and a sticky cart ..."
    # -> "every landing page and a sticky cart ...". The bold run that follows is
    # placed by a Td relative to the line start, so it moves left by the width
    # removed: "and" moves from x 233.25285 to x(",") 134.47325 plus the kept
    # word gap 0.333 * 9.96264 = 137.79086, so 95.46199.
    (b"<0054001c003b0032002d>-333<006a002e>-333<005400600051>-28<002f006d002b0069>"
     b"-333<003b0060001c0054003f0042002b0062>-333<001c004d002f>",
     b"<0054001c003b0032>-333<001c004d002f>",
     "Casa: ', 3D product graphics'"),
    (b"/F9 9.96264 Tf %.5f 0 Td" % (176.97639 + 95.46199), b"/F9 9.96264 Tf 176.97639 0 Td",
     "Casa: shift the bold run left"),
    # AlcarazAttack bullet: "(Telegram); 290+ videos, 5.4M+ views" -> "(Telegram)"
    (b"<003200480032003b0060001c004b00560063>]TJ /F9 9.96264 Tf 53.98755 0 Td"
     b"[<006b004e00790059>-383<00700042002f003200510062002d>-383<003800580039004a0059>"
     b"-383<00700042003200720062>]TJ",
     b"<003200480032003b0060001c004b0056>]TJ",
     "AlcarazAttack: '; 290+ videos, 5.4M+ views'"),
]

doc = fitz.open(SRC)
page = doc[0]
if len(PHONE.findall(page.get_text())) != 1:
    sys.exit("expected one phone number in the source header; refusing to write the PDF")
xref = page.get_contents()[0]
stream = page.read_contents()
for pattern, new, what in HEADER_EDITS:
    stream, n = re.subn(pattern, new, stream)
    if n != 1:
        sys.exit(f"content edit matched {n} times ({what}); refusing to write the PDF")
for old, new, what in CLAIM_EDITS:
    if stream.count(old) != 1:
        sys.exit(f"content edit not found exactly once ({what}); refusing to write the PDF")
    stream = stream.replace(old, new)
doc.update_stream(xref, stream)

# A tel: link would keep the number in the file even with the text gone.
# The header site link moves with its text.
for link in page.get_links():
    if link["uri"].startswith("tel:"):
        page.delete_link(link)
for link in page.get_links():
    if link["uri"].startswith("https://casadilumo.com") and link["from"].y0 < 45:
        page.delete_link(link)
        link["from"] = link["from"] + (SITE_DX, 0, SITE_DX, 0)
        page.insert_link(link)

for pg in doc:
    if PHONE.search(pg.get_text()) or any(l["uri"].startswith("tel:") for l in pg.get_links()):
        sys.exit("phone number still present; refusing to write the PDF")
doc.save(OUT, garbage=4, deflate=True, clean=True, use_objstms=1)
print(f"wrote {OUT}")
