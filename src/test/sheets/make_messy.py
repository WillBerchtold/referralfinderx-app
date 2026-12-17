"""Writes the messy .xlsx src/lib/spreadsheet.test.ts reads, laid out the way a clinic keeps one: a title row and a
date above the header, a read-me sheet before it and a hidden old sheet after, shared and inline strings, ZIPs saved
as numbers, phones as numbers, a phone and fax in one cell, a merged town, a formula, blank rows, a notes column.
Invented offices and 555 numbers only.

    python3 make_messy.py messy-referral-list.xlsx

messy-referral-list-resaved.xlsx is that file opened and saved again by LibreOffice Calc, and old-format.xls the
same saved as an old Excel file.
"""
import sys, zipfile
from xml.sax.saxutils import escape

out = sys.argv[1]
shared = []
def s(text):
    if text not in shared: shared.append(text)
    return shared.index(text)

def col(n):
    r = ""
    while n: n, k = divmod(n - 1, 26); r = chr(65 + k) + r
    return r

# Each cell: ("s", text) shared string, ("is", text) inline, ("n", number, style), ("b", 0/1),
# ("f", formula, cached_text) string formula, ("fn", formula, cached_number)
HEAD = ["Practice Name", "Specialty", "Street Address", "Suite", "City, State", "Zip", "Phone / Fax",
        "Accepting New Pts?", "Peds?", "Spanish", "Website", "Example Health Plan", "Harbor Example Plan", "Notes"]
data = [
 [("s","Harborview Cardiology Example"),("s","Cardiology"),("s","100 Example Way"),("s","Suite 2"),("s","Providence, RI"),("n",2903,1),("s","P: 401-555-0101  F: 401-555-0102"),("b",1),("s","No"),("s","Yes"),("s","harborview-cardiology.example"),("s","Y"),("s","N"),("s","Fax referrals only")],
 [("s","Bayside Dermatology Example"),("s","Dermatology"),("s","22 Sample Street"),None,None,("n",2903,1),("n",4015550103,0),("b",0),("s","Yes"),None,None,("s","N"),("s","Y"),None],
 [("f",'CONCATENATE("Mill River ","Eye Example")',"Mill River Eye Example"),("s","Ophthalmology"),("is","7 Demo Road"),None,None,("n",2903,1),("s","(401) 555-0105 / (401) 555-0106"),("s","yes"),None,("s","no"),("s","https://millriver-eye.example"),("s","y"),None,("s","call back re DOB: 01/02/1990")],
 None,
 [("s","Lantern Pediatric Example"),("s","Pediatrics"),("s","45 Placeholder Avenue"),None,("s","Cranston, RI"),("n",2910,0),("s","401-555-0107"),("s","Y"),("s","Y"),("s","Y"),None,("s","Y"),("s","Y"),None],
 [("s","Wakefield Ears Example"),("s","ENT"),("s","3 Demo Lane"),("s","Floor 2"),("s","Wakefield, RI"),("n",2879,1),("s","401 555 0109"),("s","N"),None,None,None,None,None,None],
 [("s","=1+1"),("s","Urology"),("s","9 Formula Court"),None,("s","Warwick, RI"),("n",2886,1),("s","401-555-0111"),None,None,None,None,None,None,None],
 [("s","Seaside Podiatry Example"),("s","Podiatry"),("s","1 Nowhere Road"),None,("s","Atlantis, RI"),("n",2999,1),("s","401-555-0113"),None,None,None,None,None,None,None],
 [("s","Harborview Cardiology Example"),("s","Cardiology"),("s","100 Example Way"),("s","Suite 2"),("s","Providence, RI"),("n",2903,1),("s","401-555-0101"),None,None,None,None,None,None,None],
 [("s","Pawtucket Lung Example"),("s","Pulmonology"),("s","12 Sample Blvd"),None,("s","Pawtucket, RI"),("n",2860,1),("s","Phone 401-555-0115 Fax 401-555-0116"),("s","Accepting"),("s","No"),("s","Yes"),None,("s","N"),("s","N"),None],
 [("s","Newport Sleep Example"),("s","Sleep Medicine"),("s","8 Harbor Front"),None,("s","Newport, RI"),("n",2840,1),("n",4015550117,0),("s","Not accepting"),None,None,("s","newport-sleep.example"),None,None,None],
]
# Vertical merge: "Providence, RI" fills E5:E7 (rows of the first three offices; header is row 4).
rows = []
rows.append((1, [("s", "Eastside Example Health: Specialist Referral List")]))
rows.append((2, [("s", "Updated"), ("n", 46085, 2)]))
rows.append((4, [("s", h) for h in HEAD]))
for i, r in enumerate(data):
    if r is not None: rows.append((5 + i, r))

def cell_xml(ref, c):
    if c is None: return ""
    k = c[0]
    if k == "s": return f'<c r="{ref}" t="s"><v>{s(c[1])}</v></c>'
    if k == "is": return f'<c r="{ref}" t="inlineStr"><is><t>{escape(c[1])}</t></is></c>'
    if k == "n": return f'<c r="{ref}" s="{c[2]}"><v>{c[1]}</v></c>'
    if k == "b": return f'<c r="{ref}" t="b"><v>{c[1]}</v></c>'
    if k == "f": return f'<c r="{ref}" t="str"><f>{escape(c[1])}</f><v>{escape(c[2])}</v></c>'
    raise ValueError(k)

def sheet(rows, merges):
    body = "".join(f'<row r="{r}">' + "".join(cell_xml(f"{col(j+1)}{r}", c) for j, c in enumerate(cells)) + "</row>"
                   for r, cells in rows)
    m = "".join(f'<mergeCell ref="{x}"/>' for x in merges)
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            f'<sheetData>{body}</sheetData>' + (f'<mergeCells count="{len(merges)}">{m}</mergeCells>' if merges else "") +
            '</worksheet>')

main = sheet(rows, ["A1:N1", "E5:E7"])
info = sheet([(1, [("s", "How to use this list")]), (2, [("s", "Ask the front desk before faxing.")])], [])
old = sheet([(1, [("s", "Name"), ("s", "Town")]), (2, [("s", "Old Example Office"), ("s", "Bristol")])], [])
sst = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
       f'count="{len(shared)}" uniqueCount="{len(shared)}">' +
       "".join(f'<si><t xml:space="preserve">{escape(t)}</t></si>' for t in shared) + "</sst>")
styles = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
          '<numFmts count="1"><numFmt numFmtId="164" formatCode="00000"/></numFmts>'
          '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills>'
          '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
          '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
          '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
          '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>')
wb = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
      '<sheet name="Read me" sheetId="1" r:id="rId1"/><sheet name="Referral Offices" sheetId="2" r:id="rId2"/>'
      '<sheet name="Old list" sheetId="3" state="hidden" r:id="rId3"/></sheets></workbook>')
rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + "".join(f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>' for i in (1, 2, 3))
        + '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>'
        + '<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')
ct = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + "".join(f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' for i in (1, 2, 3))
      + '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>')
root = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", ct)
    z.writestr("_rels/.rels", root)
    z.writestr("xl/workbook.xml", wb)
    z.writestr("xl/_rels/workbook.xml.rels", rels)
    z.writestr("xl/worksheets/sheet1.xml", info)
    z.writestr("xl/worksheets/sheet2.xml", main)
    z.writestr("xl/worksheets/sheet3.xml", old)
    z.writestr("xl/sharedStrings.xml", sst)
    z.writestr("xl/styles.xml", styles)
print("wrote", out)
