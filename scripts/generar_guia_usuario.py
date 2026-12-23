"""Genera la Guía Práctica del Usuario HIDRIA v1.2 (.docx).

Entradas: capturas sintéticas en docs/guia_usuario/capturas/.
Salida: docs/guia_usuario/HIDRIA_Guia_Usuario_v1.2.docx.
No usa red, credenciales ni datos reales.
"""

from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_COLOR_INDEX
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[1]
CAP = ROOT / "docs" / "guia_usuario" / "capturas"
OUT = ROOT / "docs" / "guia_usuario" / "HIDRIA_Guia_Usuario_v1.2.docx"

WINE = RGBColor(0xA6, 0x23, 0x37)
GOLD = RGBColor(0xD5, 0xAB, 0x7C)
TEAL = RGBColor(0x1A, 0x1A, 0x1A)
CREAM = "F5EFEA"
WINE_HEX = "A62337"
GOLD_HEX = "D5AB7C"
TEAL_HEX = "1A1A1A"
AMBER_HEX = "F5EFEA"
GOLD_DARK = RGBColor(0x8A, 0x5A, 0x2B)
FIG_COUNT = [0]

# Estilo visual único de los recuadros temáticos (leyenda B1).
BOX_THEMES = {
    "Regla de validación": ("F5EFEA", WINE),
    "Validación crítica": ("FFF4E5", GOLD_DARK),
    "Límite crítico": ("FFE8E8", WINE),
    "Regla de oro": ("F5EFEA", GOLD_DARK),
    "Soporte": ("EEF2F2", TEAL),
}


def shade(cell, hex_color: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    tc_pr.append(shd)


def set_cell_margins(cell, top=80, bottom=80, left=120, right=120) -> None:
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    mar = OxmlElement("w:tcMar")
    for tag, value in (("top", top), ("bottom", bottom), ("left", left), ("right", right)):
        node = OxmlElement(f"w:{tag}")
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")
        mar.append(node)
    tc_pr.append(mar)


def box(doc, title: str, body: str, fill: str = AMBER_HEX, title_color: RGBColor = WINE):
    theme = BOX_THEMES.get(title)
    if theme is not None:
        fill, title_color = theme
    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = True
    tr_pr = table.rows[0]._tr.get_or_add_trPr()
    tr_pr.append(OxmlElement("w:cantSplit"))
    cell = table.cell(0, 0)
    shade(cell, fill)
    set_cell_margins(cell)
    p = cell.paragraphs[0]
    r = p.add_run(title + "  ")
    r.bold = True
    r.font.color.rgb = title_color
    r.font.size = Pt(10)
    r2 = p.add_run(body)
    r2.font.size = Pt(9.5)
    doc.add_paragraph()


def current_figure() -> int:
    return FIG_COUNT[0]


def caption(doc, text: str):
    FIG_COUNT[0] += 1
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(f"Figura {FIG_COUNT[0]}. {text}")
    r.italic = True
    r.font.size = Pt(8.5)
    r.font.color.rgb = RGBColor(0x66, 0x66, 0x66)


def field_checklist(doc, items: list[str]):
    """Mini-checklist de campo al cierre de cada módulo (B3)."""
    p = doc.add_paragraph()
    r = p.add_run("Antes de salir de esta pantalla:")
    r.bold = True
    r.font.color.rgb = WINE
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.space_after = Pt(1)
    p.paragraph_format.keep_with_next = True
    for item in items:
        q = doc.add_paragraph()
        q.paragraph_format.left_indent = Cm(0.35)
        q.paragraph_format.space_after = Pt(0)
        qr = q.add_run("☐ ")
        qr.bold = True
        qr.font.color.rgb = WINE
        q.add_run(item)


def gate_box(doc, gate: str | None, deliverable: str, detail: str = ""):
    """Caja estandarizada de gate/entregable (B6): misma estructura en todos los módulos."""
    rows: list[tuple[str, str, str]] = []
    if gate:
        rows.append(("🔒 " + gate, detail or "Condición de avance verificada por el servidor.", "FFF4E5"))
    rows.append(("✅ Entregable", deliverable, "F5EFEA"))
    table = doc.add_table(rows=len(rows), cols=2)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    for row, (label, text, fill) in zip(table.rows, rows):
        row._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))
        c0, c1 = row.cells
        c0.width = Cm(4.0)
        c1.width = Cm(13.5)
        for cell in (c0, c1):
            shade(cell, fill)
            set_cell_margins(cell, 40, 40, 80, 80)
            cell.paragraphs[0].paragraph_format.space_after = Pt(0)
        rr = c0.paragraphs[0].add_run(label)
        rr.bold = True
        rr.font.size = Pt(11)
        rr.font.color.rgb = GOLD_DARK if "Gate" in label else WINE
        rr2 = c1.paragraphs[0].add_run(text)
        rr2.font.size = Pt(11)


def h1(doc, text: str, kicker: str | None = None):
    if kicker:
        p = doc.add_paragraph()
        p.paragraph_format.page_break_before = True
        r = p.add_run(kicker.upper())
        r.font.size = Pt(8)
        r.font.bold = True
        r.font.color.rgb = GOLD
        r.font.name = "Montserrat"
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.keep_with_next = True
    p = doc.add_heading(level=1)
    if not kicker:
        p.paragraph_format.page_break_before = True
    r = p.add_run(text)
    r.font.size = Pt(14)
    r.font.bold = True
    r.font.color.rgb = WINE
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.keep_with_next = True
    # línea dorada inferior
    pPr = p._p.get_or_add_pPr()
    borders = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "8")
    bottom.set(qn("w:space"), "2")
    bottom.set(qn("w:color"), GOLD_HEX)
    borders.append(bottom)
    pPr.append(borders)


def h2(doc, text: str):
    p = doc.add_heading(level=2)
    r = p.add_run(text)
    r.font.size = Pt(12)
    r.font.bold = True
    r.font.color.rgb = TEAL
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.keep_with_next = True


def body(doc, text: str, bold_lead: str | None = None):
    p = doc.add_paragraph()
    if bold_lead:
        r = p.add_run(bold_lead)
        r.bold = True
    p.add_run(text)
    p.paragraph_format.space_after = Pt(3)


def bullets(doc, items: list[str]):
    for item in items:
        p = doc.add_paragraph(style="List Bullet")
        p.add_run(item)
        p.paragraph_format.space_after = Pt(1)


def fields_table(doc, rows: list[tuple[str, str, str]]):
    table = doc.add_table(rows=1, cols=3)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    widths = [Cm(4.1), Cm(4.1), Cm(8.3)]
    hdr = table.rows[0].cells
    for i, title in enumerate(("Campo", "Obligatorio / formato", "Regla de llenado")):
        hdr[i].text = ""
        p = hdr[i].paragraphs[0]
        r = p.add_run(title)
        r.bold = True
        r.font.size = Pt(8.5)
        r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
        shade(hdr[i], WINE_HEX)
        set_cell_margins(hdr[i], 50, 50, 80, 80)
        hdr[i].width = widths[i]
    for idx, (campo, formato, regla) in enumerate(rows):
        cells = table.add_row().cells
        for i, value in enumerate((campo, formato, regla)):
            cells[i].text = ""
            p = cells[i].paragraphs[0]
            r = p.add_run(value)
            r.font.size = Pt(8.5)
            if i == 0:
                r.bold = True
            cells[i].width = widths[i]
            set_cell_margins(cells[i], 40, 40, 80, 80)
            if idx % 2 == 0:
                shade(cells[i], CREAM)
    doc.add_paragraph().paragraph_format.space_after = Pt(0)


def image(doc, name: str, width_inches: float = 6.7):
    stem = name[:-4]
    exact = CAP / name
    parts = sorted(CAP.glob(f"{stem}-[0-9].png"))
    paths = [exact] if exact.exists() else parts
    for index, path in enumerate(paths):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        shape = p.add_run().add_picture(str(path), width=Inches(width_inches))
        shape._inline.docPr.set("descr", f"{stem} parte {index + 1}")
        p.paragraph_format.space_after = Pt(1)
        if len(paths) > 1 and index < len(paths) - 1:
            cont = doc.add_paragraph()
            cont.alignment = WD_ALIGN_PARAGRAPH.CENTER
            cr = cont.add_run("Continuación de la vista anterior")
            cr.italic = True
            cr.font.size = Pt(11)
            cr.font.color.rgb = RGBColor(0x59, 0x59, 0x59)


def add_page_number(paragraph):
    run = paragraph.add_run()
    fld_char1 = OxmlElement("w:fldChar")
    fld_char1.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = "PAGE"
    fld_char2 = OxmlElement("w:fldChar")
    fld_char2.set(qn("w:fldCharType"), "end")
    run._r.append(fld_char1)
    run._r.append(instr)
    run._r.append(fld_char2)


# ---------------------------------------------------------------- documento
doc = Document()
cp = doc.core_properties
cp.title = "Guía Práctica del Usuario de HIDRIA — MD-OHI"
cp.author = "Subsecretaría de Desarrollo y Fomento Industrial — SRHDS Tamaulipas"
cp.subject = "Metodología de Diagnóstico para la Optimización Hídrica Industrial (MD-OHI)"
cp.comments = "Documento institucional sintético; sin datos reales."
cp.created = __import__("datetime").datetime(2026, 12, 23, 9, 0, 0)
cp.last_modified_by = "Subsecretaría de Desarrollo y Fomento Industrial — SRHDS Tamaulipas"
section = doc.sections[0]
section.page_width = Inches(8.5)  # Carta (Letter)
section.page_height = Inches(11.0)
section.top_margin = Cm(1.5)
section.bottom_margin = Cm(1.3)
section.left_margin = Cm(1.6)
section.right_margin = Cm(1.6)

styles = doc.styles
normal = styles["Normal"]
normal.font.name = "Calibri"
normal.font.size = Pt(11)
normal.paragraph_format.space_after = Pt(3)
normal.paragraph_format.line_spacing = 1.2
normal.paragraph_format.widow_control = True
for style_name, size, color in (("Heading 1", 14, WINE), ("Heading 2", 12, TEAL)):
    st = styles[style_name]
    st.font.name = "Montserrat"
    st.font.size = Pt(size)
    st.font.color.rgb = color
    st.paragraph_format.keep_with_next = True
try:
    styles["Hyperlink"].font.color.rgb = RGBColor(0x33, 0x33, 0x33)
    styles["Hyperlink"].font.underline = False
except Exception:
    pass
for name, size in (("TOC 1", 12), ("TOC 2", 11)):
    try:
        styles[name].font.color.rgb = RGBColor(0x33, 0x33, 0x33)
        styles[name].font.name = "Montserrat"
        styles[name].font.size = Pt(size)
    except Exception:
        pass
for st in styles:
    try:
        if st.font is not None and st.font.name and "Courier" in st.font.name:
            st.font.name = "Montserrat"
    except Exception:
        pass

# Header/footer institucional (SRHDS)
def _border(paragraph, edge: str, color: str = GOLD_HEX):
    pPr = paragraph._p.get_or_add_pPr()
    borders = OxmlElement("w:pBdr")
    node = OxmlElement(f"w:{edge}")
    node.set(qn("w:val"), "single")
    node.set(qn("w:sz"), "8")
    node.set(qn("w:space"), "0")
    node.set(qn("w:color"), color)
    borders.append(node)
    pPr.append(borders)


def _tab_stops(paragraph):
    pPr = paragraph._p.get_or_add_pPr()
    tabs = OxmlElement("w:tabs")
    tab = OxmlElement("w:tab")
    tab.set(qn("w:val"), "right")
    tab.set(qn("w:pos"), "9360")
    tabs.append(tab)
    pPr.append(tabs)


header = section.header.paragraphs[0]
header.text = ""
header.paragraph_format.tab_stops.add_tab_stop(Inches(6.5), 2)  # 2 = RIGHT
r = header.add_run("Guía del Usuario MD-OHI")
r.font.name = "Montserrat"
r.font.size = Pt(11)
r.bold = True
r.font.color.rgb = WINE
header.add_run("\t")
r = header.add_run("SRHDS · Tamaulipas")
r.font.name = "Montserrat"
r.font.size = Pt(11)
r.font.color.rgb = RGBColor(0x59, 0x59, 0x59)
_border(header, "bottom")

footer = section.footer.paragraphs[0]
footer.text = ""
footer.paragraph_format.tab_stops.add_tab_stop(Inches(6.5), 2)
r = footer.add_run("Subsecretaría de Desarrollo y Fomento Industrial — SRHDS")
r.font.name = "Calibri"
r.font.size = Pt(11)
r.font.color.rgb = RGBColor(0x59, 0x59, 0x59)
footer.add_run("\t")
r = footer.add_run("Página ")
r.font.name = "Montserrat"
r.font.size = Pt(11)
r.bold = True
r.font.color.rgb = WINE
add_page_number(footer)
_border(footer, "top")

# PORTADA (identidad institucional SRHDS)
logo = ROOT / "docs" / "guia_usuario" / "assets" / "logo_institucional.png"
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
logo_shape = p.add_run().add_picture(str(logo), width=Inches(6.25))
logo_shape._inline.docPr.set("descr", "Logotipo institucional del Gobierno del Estado de Tamaulipas y de la Secretaría de Recursos Hidráulicos para el Desarrollo Social")
p.paragraph_format.space_after = Pt(24)

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Guía Práctica del Usuario de HIDRIA")
r.font.name = "Montserrat"
r.font.size = Pt(20)
r.bold = True
r.font.color.rgb = WINE
p.paragraph_format.space_after = Pt(8)

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Metodología de Diagnóstico para la Optimización Hídrica Industrial (MD-OHI)")
r.font.name = "Montserrat"
r.font.size = Pt(11)
r.bold = True
r.font.color.rgb = RGBColor(0x8A, 0x5A, 0x2B)
p.paragraph_format.space_after = Pt(10)

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Programa «Empresas Hídricamente Responsables»")
r.font.name = "Montserrat"
r.font.size = Pt(12)
r.bold = True
r.font.color.rgb = RGBColor(0x1A, 0x1A, 0x1A)
p.paragraph_format.space_after = Pt(18)

for line in [
    "Subsecretaría de Desarrollo y Fomento Industrial",
    "Secretaría de Recursos Hidráulicos para el Desarrollo Social de Tamaulipas",
    "Gobierno del Estado de Tamaulipas",
]:
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(line)
    r.font.name = "Montserrat"
    r.font.size = Pt(11)
    r.font.color.rgb = RGBColor(0x33, 0x33, 0x33)
    p.paragraph_format.space_after = Pt(2)

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(14)
r = p.add_run("La MD-OHI es implementada por la Secretaría de Recursos Hidráulicos para el Desarrollo Social de Tamaulipas, a través de la Subsecretaría de Desarrollo y Fomento Industrial.")
r.font.name = "Calibri"
r.font.size = Pt(11)
r.font.color.rgb = RGBColor(0x33, 0x33, 0x33)

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(18)
r = p.add_run("HIDRIA · Plataforma del Ecosistema de Circularidad Tecnológica")
r.font.name = "Montserrat"
r.font.size = Pt(11)
r.font.color.rgb = RGBColor(0x59, 0x59, 0x59)

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(12)
r = p.add_run("Entorno piloto: https://app.hidriaect.com")
r.font.name = "Montserrat"
r.font.size = Pt(11)
r.bold = True
r.font.color.rgb = WINE
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Respaldo: https://hidria-ect.horacio-martinez.workers.dev")
r.font.name = "Montserrat"
r.font.size = Pt(11)
r.font.color.rgb = RGBColor(0x59, 0x59, 0x59)
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(24)
r = p.add_run("Tamaulipas, México — Diciembre de 2026 · Versión 1.2")
r.font.name = "Montserrat"
r.font.size = Pt(11)
r.font.color.rgb = RGBColor(0x59, 0x59, 0x59)

# CÓMO USAR ESTA GUÍA (página 2)
h1(doc, "Cómo usar esta guía", "Guía Práctica del Usuario")
body(doc, " Esta guía acompaña el diagnóstico de una planta durante seis semanas. Cada módulo explica qué hace, cómo se captura, qué reglas aplica el servidor y qué debes revisar antes de salir de la pantalla. Empieza por «Qué hay de nuevo en v1.2» y por «Encuentra tu tarea»; después consulta el módulo que necesites.", "Propósito:")
h2(doc, "Leyenda visual de los recuadros")
body(doc, " Los recuadros temáticos usan un color y un significado uniformes en toda la guía. La caja de gate/entregable (🔒 Gate / ✅ Entregable) se explica más abajo.", "Código de color:")
legend = [
    ("Regla de validación", "F5EFEA", WINE, "El servidor o la metodología imponen una regla; si no se cumple, la acción no avanza.", "Ejemplo: una fecha de reprogramación fuera del calendario."),
    ("Validación crítica", "FFF4E5", GOLD_DARK, "Control que bloquea una acción y exige revisión antes de continuar.", "Ejemplo: un documento sin hash no cuenta para la matriz 10/10."),
    ("Límite crítico", "FFE8E8", WINE, "Umbral numérico o temporal que no debe superarse.", "Ejemplo: brecha BHE ≤ 10 %; cierre de bitácora ≤ 24 h."),
    ("Regla de oro", "F5EFEA", GOLD_DARK, "Práctica obligatoria de calidad, evidencia, privacidad o uso correcto.", "Ejemplo: no capturar datos personales; no cambiar el IVOH desde el cliente."),
    ("Soporte", "EEF2F2", TEAL, "A quién acudir y qué información conservar para reportar una incidencia.", "Ejemplo: Coordinación SRHDS y UCI; folio, hora y mensaje."),
]
lt = doc.add_table(rows=1, cols=4)
lt.style = "Table Grid"
lt.alignment = WD_TABLE_ALIGNMENT.CENTER
for i, title in enumerate(("Recuadro", "Color", "Qué significa", "Cuándo aparece")):
    c = lt.rows[0].cells[i]
    c.text = ""
    rr = c.paragraphs[0].add_run(title)
    rr.bold = True
    rr.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    shade(c, WINE_HEX)
for name, fill, color, meaning, example in legend:
    cells = lt.add_row().cells
    cells[0].text = ""
    cells[0].paragraphs[0].add_run(name).bold = True
    cells[0].paragraphs[0].runs[0].font.color.rgb = color
    cells[0].paragraphs[0].runs[0].font.size = Pt(11)
    cells[1].text = ""
    cells[1].paragraphs[0].add_run("■").font.color.rgb = color
    cells[1].paragraphs[0].runs[0].font.size = Pt(11)
    color_name = "vino" if color == WINE else ("dorado" if color == GOLD_DARK else "tinta")
    base_name = "crema" if fill in ("F5EFEA", "FFF4E5") else ("rojo claro" if fill == "FFE8E8" else "gris claro")
    cells[1].paragraphs[0].add_run(f"  {base_name} · {color_name}").font.size = Pt(11)
    shade(cells[0], fill)
    shade(cells[1], fill)
    for j, text in ((2, meaning), (3, example)):
        cells[j].text = ""
        cells[j].paragraphs[0].add_run(text).font.size = Pt(11)
doc.add_paragraph()
h2(doc, "Cómo leer las figuras, los gates y los cierres")
bullets(doc, [
    "Las capturas se numeran como Figura 1, Figura 2, etc. y el texto las cita; si una vista ocupa dos imágenes, la leyenda lo indica.",
    "Cada módulo inicia en página nueva. Al final encontrarás una caja 🔒 Gate / ✅ Entregable con la condición que el servidor verifica y el producto que deja el módulo.",
    "Antes de salir de cada pantalla hay un mini-checklist de campo (☐) con 3 o 4 verificaciones; complétalo para evitar retrabajo.",
    "Los recuadros de la leyenda son parte de la explicación, no sustituyen los contratos ni los mensajes del servidor.",
])
# CONTENIDO
h1(doc, "Contenido", "Guía Práctica del Usuario")
toc = doc.add_paragraph()
fld = OxmlElement("w:fldSimple")
fld.set(qn("w:instr"), 'TOC \\o "1-2" \\h \\z \\u')
run = OxmlElement("w:r")
t = OxmlElement("w:t")
t.text = "Actualiza el campo (F9) para ver el índice."
run.append(t)
fld.append(run)
toc._p.append(fld)
# QUÉ HAY DE NUEVO EN v1.2
h1(doc, "Qué hay de nuevo en v1.2", "Actualización de la guía")
body(doc, " La versión 1.2 incorpora el acceso a producción y la instalación de la app como PWA, la explicación de las notificaciones en tiempo real y el límite de 80 caracteres para el rol responsable en la ficha de acción. También renueva la lectura visual de la guía.", "Resumen:")
bullets(doc, [
    "Acceso a producción en https://app.hidriaect.com, con la URL temporal de respaldo y nota de entorno piloto.",
    "Instalación y actualización de la app (PWA): botón de instalación, aviso de nueva versión, shell offline y persistencia de almacenamiento; se conserva «Trabajo Offline-First».",
    "Campana de notificaciones: eventos en tiempo real que refrescan la vista; el estado persistente vive en Postgres.",
    "Ficha de acción (M9): responsable_rol con máximo 80 caracteres (migración m61/P1).",
    "NOM-151: módulo desplegado pero deshabilitado (NOM151_ENABLED=false) hasta activación institucional.",
    "Nomenclatura IVOH unificada a «Índice de Valor de Optimización Hídrica», conforme a la MD-OHI; se somete a ratificación del PO.",
    "Nuevas páginas de orientación (cómo usar, índice por rol), figuras numeradas, gates/entregables uniformes, cronograma visual, glosario en tabla, mini-checklists y control de versiones en anexo.",
])
box(doc, "Ratificación del PO", "El cambio de denominación del IVOH a «Índice de Valor de Optimización Hídrica» se registra para ratificación del Product Owner; la forma oficial coincide con la MD-OHI. Cualquier ajuste posterior se anota en el historial de versiones.", "F5EFEA", WINE)
body(doc, " El historial completo de versiones está en el anexo final (v1.0, v1.1 y v1.2).", "Historial:")

# ENCUENTRA TU TAREA POR ROL
h1(doc, "Encuentra tu tarea", "Índice por rol")
body(doc, " Usa esta tabla para ir directo a las secciones que necesitas según tu rol. La asignación real de permisos se valida en el servidor; si una sección no aparece para tu usuario, solicita revisión a la Coordinación.", "Cómo usarla:")
role_rows = [
    ("Coordinación SRHDS", "M0 · Acceso y dashboard (notificaciones y PWA) → M1 Empresas → M2/M11 Diagnósticos y fases → M3 Checklist → M4 CAT → M8 IVOH y R4 → M9 Reporte, aceptación y Plan → M10 Bitácora → mapa de roles → Runbook de Operación (docs/09) para coordinación/UCI."),
    ("Equipo técnico (UCI)", "M0 (instalar/actualizar la app) → M3 Checklist → M4 CAT → M5 IIH → M6 BHE → M7 Muestreo y custodia → M8 IVOH → M10 Bitácora → M12 Aula; apóyate en el mini-checklist de cada módulo y en el Runbook de Operación."),
    ("Empresa", "M0 · Acceso y dashboard → M1 datos de la empresa → M2/M11 avance del diagnóstico → M10 bitácora → M12 Aula; la empresa no emite el reporte ni valida gates."),
    ("Observador", "M0 · Acceso y dashboard → M2/M11 consulta del diagnóstico → M13 Tablero institucional (si está autorizado) → anexos de privacidad; no captura, no valida y no emite."),
    ("Dirección", "M0 · Acceso y dashboard → M13 Tablero institucional CAP-01…04 → M9 Reporte (solo lectura/autorizado) → anexos; el tablero solo muestra agregados con k ≥ 3."),
]
rt = doc.add_table(rows=1, cols=2)
rt.style = "Table Grid"
rt.alignment = WD_TABLE_ALIGNMENT.CENTER
for i, title in enumerate(("Rol", "Secciones y tareas relevantes")):
    c = rt.rows[0].cells[i]
    c.text = ""
    rr = c.paragraphs[0].add_run(title)
    rr.bold = True
    rr.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    shade(c, WINE_HEX)
for rol, tareas in role_rows:
    cells = rt.add_row().cells
    cells[0].text = ""
    cells[0].paragraphs[0].add_run(rol).bold = True
    cells[1].text = ""
    cells[1].paragraphs[0].add_run(tareas).font.size = Pt(11)
    set_cell_margins(cells[0], 40, 40, 80, 80)
    set_cell_margins(cells[1], 40, 40, 80, 80)
doc.add_paragraph()

# FLUJO / CRONOGRAMA OFICIAL MD-OHI (Manual §7 y Taller, 6 semanas)
h1(doc, "El recorrido en seis semanas", "Cronograma MD-OHI")
body(doc, " El diagnóstico se ejecuta en un máximo de seis semanas naturales, con tres visitas de campo (semanas 2, 3 y 5) y cinco reuniones con la empresa (R1, R2, R3, R4 y R5). Cada semana cierra con un entregable verificable que se integra al expediente. Fuente: Manual MD-OHI §7 y Taller de la Metodología; este cronograma prevalece sobre resúmenes previos.", "Ruta crítica:")
h2(doc, "Línea de tiempo visual")
body(doc, " La franja muestra los hitos de campo y las reuniones de validación; la tabla siguiente conserva el detalle de cada semana y sus entregables. Las visitas V1–V3 y las reuniones R1–R5 son hitos del expediente.", "Cómo leerla:")
timeline = [
    ("Hito", ["R1", "V1 · R2", "V2", "R3", "V3 · R4", "R5"]),
    ("Entregable", ["Expediente y minuta", "Registro V1", "Muestras en custodia", "Balance validado", "IVOH y cartera", "Reporte y Plan"]),
]
tl = doc.add_table(rows=3, cols=7)
tl.style = "Table Grid"
tl.alignment = WD_TABLE_ALIGNMENT.CENTER
for i, title in enumerate(("Etapa", "Semana 1", "Semana 2", "Semana 3", "Semana 4", "Semana 5", "Semana 6")):
    c = tl.rows[0].cells[i]
    c.text = ""
    rr = c.paragraphs[0].add_run(title)
    rr.bold = True
    rr.font.size = Pt(11)
    rr.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    shade(c, WINE_HEX)
for r_i, (label, values) in enumerate(timeline, start=1):
    cells = tl.rows[r_i].cells
    cells[0].text = ""
    rr = cells[0].paragraphs[0].add_run(label)
    rr.bold = True
    rr.font.size = Pt(11)
    rr.font.color.rgb = WINE
    for j, value in enumerate(values, start=1):
        cells[j].text = ""
        vr = cells[j].paragraphs[0].add_run(value)
        vr.font.size = Pt(11)
        shade(cells[j], CREAM if r_i == 1 else "F5EFEA")
h2(doc, "Detalle por semana")
flow = [
    ("Semana 1", "Arranque y documentación: R1 (máx. 2 h), entrega de los 5 documentos básicos, envío del CAT y acuerdo de calendario.", "M1, M2, M3, M4", "Expediente validado y minuta R1."),
    ("Semana 2", "Análisis documental y Campo I: gabinete, visita V1 (1 jornada), verificación del inventario, R2.", "M2, M3, M4, M5, M10", "Registro de visita V1 y cuestionario."),
    ("Semana 3", "Campo II: visita V2 (1 jornada), medición de caudales, muestreo del efluente y cadena de custodia.", "M7, M10", "Mediciones y muestras en custodia."),
    ("Semana 4", "Balance y laboratorio: resultados, BHE de 12 meses, indicadores base y R3.", "M6, M7, M10", "Balance validado e informe preliminar."),
    ("Semana 5", "IVOH por áreas: 44 preguntas, seis factores, checklist R4, cartera, visita V3 (½ jornada) y R4.", "M8, M9, M10", "IVOH calculado y cartera priorizada."),
    ("Semana 6", "Reporte y Plan de Acción: checklist TdR 13/13, Gantt, R5 y firma del plan.", "M9, M10", "Reporte y Plan de Acción firmados."),
]
t = doc.add_table(rows=1, cols=4)
t.style = "Table Grid"
t.alignment = WD_TABLE_ALIGNMENT.CENTER
for i, title in enumerate(("Semana", "Qué se hace / visita o reunión", "Módulos", "Entregable")):
    c = t.rows[0].cells[i]
    c.text = ""
    rr = c.paragraphs[0].add_run(title)
    rr.bold = True
    rr.font.name = "Calibri"
    rr.font.size = Pt(11)
    rr.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    shade(c, WINE_HEX)
for idx, row in enumerate(flow):
    cells = t.add_row().cells
    for i, value in enumerate(row):
        cells[i].text = ""
        rr = cells[i].paragraphs[0].add_run(value)
        rr.font.name = "Calibri"
        rr.font.size = Pt(11)
        if i == 0:
            rr.bold = True
        if idx % 2 == 0:
            shade(cells[i], CREAM)
box(doc, "Reglas de la ruta", "El reporte no se emite sin matriz 10/10 + checklist TdR 13/13; la bitácora cierra en ≤ 24 h; la brecha del BHE no debe superar 10 %. Las visitas V1, V2 y V3 y las reuniones R1–R5 son hitos del expediente.", "F5EFEA", WINE)
# INTRO
h1(doc, "Antes de empezar", "Guía rápida")
body(doc, " La Secretaría de Recursos Hidráulicos para el Desarrollo Social de Tamaulipas, a través de la Subsecretaría de Desarrollo y Fomento Industrial, implementa el Programa «Empresas Hídricamente Responsables» y la Metodología de Diagnóstico para la Optimización Hídrica Industrial (MD-OHI). HIDRIA acompaña el diagnóstico de una planta a lo largo de seis semanas, desde la evidencia inicial hasta el reporte ejecutivo y el Plan de Acción. Esta guía resume el cronograma, los entregables y los datos que debes capturar en cada módulo.", "Para qué sirve:")
body(doc, " Las vistas de consulta pueden abrirse con conectividad intermitente. La captura sin red está limitada al alcance P2-03: CAT requiere conexión para abrir el formulario y cargar el banco; no hay banco de preguntas offline. Si la red falla con el formulario ya cargado, la respuesta se encola y se sincroniza al volver la red, sin validar gates offline. BHE, IIH y el resto de formularios requieren conexión. La emisión de reporte, la reprogramación de hitos, M7, M12, M13 y la firma NOM-151 también requieren conexión.", "Trabajo Offline-First:")

h2(doc, "Roles de trabajo")
roles = [
    ("Coordinación SRHDS", "Coordina el diagnóstico, valida gates, emite el reporte y reprograma hitos."),
    ("Equipo técnico", "Captura CAT, IIH, BHE, IVOH, bitácora, muestras y evidencias."),
    ("Empresa", "Consulta avances, aporta documentos y participa en la bitácora."),
    ("Observador", "Consulta información autorizada; no captura ni emite."),
    ("Administrador institucional", "Administra usuarios y consulta tableros agregados."),
]
table = doc.add_table(rows=1, cols=2)
table.style = "Table Grid"
hdr = table.rows[0].cells
for i, title in enumerate(("Rol", "Qué puede hacer")):
    hdr[i].text = ""
    rr = hdr[i].paragraphs[0].add_run(title)
    rr.bold = True
    rr.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    rr.font.size = Pt(8.5)
    shade(hdr[i], WINE_HEX)
    set_cell_margins(hdr[i], 50, 50, 80, 80)
for rol, alcance in roles:
    cells = table.add_row().cells
    cells[0].text = rol
    cells[0].paragraphs[0].runs[0].bold = True
    cells[0].paragraphs[0].runs[0].font.size = Pt(8.5)
    cells[1].text = alcance
    cells[1].paragraphs[0].runs[0].font.size = Pt(8.5)
    for c in cells:
        set_cell_margins(c, 40, 40, 80, 80)

box(doc, "Reglas de oro", "Usa siempre el correo institucional, activa el segundo factor (2FA) y no compartas tu sesión. Nomenclatura oficial: SRHDS, Subsecretaría de Desarrollo y Fomento Industrial y UCI.", "F5EFEA", WINE)
body(doc, " Todo el diagnóstico se concentra en tres productos verificables que nacen de la misma evidencia: el balance hídrico enriquecido, la calificación IVOH y el Reporte con Plan de Acción. Cada uno tiene un módulo y un entregable semanal asociado.", "Tres productos del diagnóstico:")



# ACCESO
h1(doc, "Acceso y dashboard", "M0 · Inicio")
body(doc, " Abre https://app.hidriaect.com (entorno piloto; respaldo: https://hidria-ect.horacio-martinez.workers.dev), captura tu correo y contraseña, y completa el 2FA si tu cuenta lo requiere. Al ingresar verás el panel de inicio con el estado de tu organización y los módulos habilitados según tu rol.", "Inicio de sesión:")
image(doc, "guia-00-login.png", 6.1)
caption(doc, "Pantalla de acceso institucional. No introduzcas credenciales personales fuera del dominio autorizado.")
body(doc, f" En la Figura 1 se muestra la pantalla de acceso institucional; usa el correo autorizado y el 2FA si aplica.")
body(doc, " La plataforma opera en el entorno piloto https://app.hidriaect.com; la URL https://hidria-ect.horacio-martinez.workers.dev es un respaldo técnico y no debe usarse como dirección principal. No uses datos reales en entornos de prueba.", "Entorno piloto:")
body(doc, " El panel muestra la sesión verificada, la organización y los módulos disponibles. Desde la barra superior puedes cambiar de organización (si tienes acceso a más de una), revisar notificaciones y cerrar sesión.", "Dashboard:")
image(doc, "guia-01-dashboard.png", 6.1)
caption(doc, "Panel de inicio: estado de sesión, organización y acceso a los módulos M1–M13.")
body(doc, f" En la Figura {current_figure()} se muestra la barra superior: selector de organización, campana de notificaciones y menú de sesión. El panel no sustituye las reglas de cada módulo; los accesos visibles dependen de tu rol.", "Dashboard:")
h2(doc, "Campana de notificaciones y eventos en tiempo real")
body(doc, " La campana de la barra superior muestra los eventos del usuario y del diagnóstico autorizado. Se actualiza en tiempo real mediante los canales privados de Realtime: Realtime solo refresca la vista; el estado persistente vive en Postgres (tabla de notificaciones). Si cierras sesión o recargas, la campana vuelve a leer lo persistido; no es un chat ni un historial infinito.", "Qué hace:")
image(doc, "guia-23-notificaciones.png", 6.1)
caption(doc, "Campana de notificaciones abierta en el dashboard: eventos sintéticos del usuario; la fuente persistente es Postgres y Realtime solo refresca.")
body(doc, f" En la Figura {current_figure()} la campana está desplegada. Revisa los eventos sin leer y anota el folio o la referencia; no compartas capturas con datos personales. La campana no reemplaza el correo institucional ni las actas firmadas.", "Cómo leerla:")
h2(doc, "Instalación y actualización de la app (PWA)")
body(doc, " HIDRIA es una PWA: puedes instalarla como aplicación en escritorio o móvil, y el shell de la interfaz puede abrirse sin conexión. Los datos y las validaciones requieren conexión, salvo el alcance offline descrito en «Trabajo Offline-First» al inicio de esta guía.", "Instalación:")
bullets(doc, [
    "En escritorio compatible, entra a «Acerca de HIDRIA» y pulsa «Instalar HIDRIA» (el navegador puede mostrarlo como «Instalar aplicación»).",
    "Si el navegador no ofrece el botón, usa el menú del navegador → «Instalar aplicación»; en iOS usa Compartir → «Añadir a pantalla de inicio».",
    "Pulsa «Preparar almacenamiento sin conexión» para solicitar persistencia al navegador; es una solicitud best-effort y puede ser denegada.",
    "El uso sin conexión se limita al shell offline y a las vistas permitidas; no hay banco de preguntas offline ni validaciones de gates sin red. Ver «Trabajo Offline-First».",
])
image(doc, "guia-21-pwa-install.png", 6.1)
caption(doc, "Acerca de HIDRIA: sección «Instalación y uso sin conexión» con el botón «Instalar HIDRIA» y la preparación de almacenamiento.")
body(doc, f" En la Figura {current_figure()} se muestra la sección de instalación. Un botón deshabilitado o ausente no es un error: el navegador decide si ofrece el prompt; usa el menú del navegador o la ruta manual de iOS.", "Instalar:")
h2(doc, "Aviso de versión nueva")
body(doc, " Cuando el service worker detecta una versión nueva, aparece el aviso «Hay una versión nueva de HIDRIA» con dos acciones: «Actualizar ahora» y «Después». La app nunca se recarga sola; la actualización se aplica solo si pulsas «Actualizar ahora», para no interrumpir una captura o una sesión en curso.", "Actualización:")
image(doc, "guia-22-pwa-update.png", 6.1)
caption(doc, "Aviso de nueva versión de HIDRIA (service worker en espera) con «Actualizar ahora» y «Después»; la app no se recarga automáticamente.")
body(doc, f" En la Figura {current_figure()} el aviso ocupa la parte superior de la aplicación. Si estás capturando, elige «Después» y actualiza al terminar; si actualizas, espera la recarga y verifica que tu sesión siga activa.", "Qué hacer:")
box(doc, "2FA y sesión", "Si el 2FA está activo, el acceso solicita el código de tu aplicación autenticadora. No cierres la pestaña durante la validación: el token se renueva automáticamente.", "F5EFEA", TEAL)
field_checklist(doc, [
    "La URL es https://app.hidriaect.com y la sesión muestra tu organización correcta.",
    "Revisaste la campana de notificaciones y no hay eventos pendientes que afecten tu tarea.",
    "Instalaste la app o conoces la ruta manual de tu navegador/iOS, y preparaste el almacenamiento sin conexión.",
    "Si apareció una versión nueva, decidiste «Actualizar ahora» o «Después» de forma consciente.",
])
gate_box(doc, None, "Sesión verificada, app instalable/actualizable y notificaciones comprendidas para operar el piloto.")


# M1
h1(doc, "M1 · Registro de empresas", "Operación")
body(doc, " Da de alta la empresa atendida y su planta. La organización se toma de tu sesión; el identificador y las fechas los asigna el servidor. Los campos con asterisco son obligatorios y no se pueden dejar vacíos.", "Flujo:")
bullets(doc, [
    "Entra a Empresas y pulsa «Nueva empresa».",
    "Captura razón social y nombre de la planta tal como aparecen en el acta constitutiva.",
    "Selecciona giro industrial y ciclo de vida (prospecto, activo, suspendido).",
    "Completa domicilio, municipio y organismo operador de agua.",
    "Revisa y guarda; el folio se genera del lado servidor.",
])
fields_table(doc, [
    ("Razón social", "Texto · 3–200 caracteres", "Nombre legal completo, sin abreviaturas."),
    ("Nombre de la planta", "Texto · 3–120", "Nombre del sitio que se diagnosticará."),
    ("Giro industrial", "Catálogo", "manufacturera, maquiladora, termoeléctrica, alimentos y bebidas u otra."),
    ("Calle, colonia, CP, municipio", "Texto / 5 dígitos", "Domicilio fiscal o de la planta; el CP debe tener 5 dígitos."),
    ("Organismo operador", "Texto", "COMAPA, JAD u otro operador local."),
    ("Latitud / longitud", "Decimal opcional", "Solo si se cuenta con coordenadas verificadas."),
])
image(doc, "guia-02-empresa-form.png", 6.7)
caption(doc, "Alta de empresa (M1): identificación y datos generales; completa domicilio, organismo operador y coordenadas en la misma tarjeta.")
body(doc, f" La Figura {current_figure()} muestra el formulario de alta; captura razón social y planta tal como aparecen en el acta y verifica el domicilio antes de guardar.")
box(doc, "Validación crítica", "No uses datos personales de terceros en el nombre de la planta. Una empresa con RFC o razón social duplicada debe revisarse con la Coordinación antes de crear un segundo registro.", "F5EFEA", WINE)


field_checklist(doc, [
    "La razón social y el domicilio coinciden con el documento legal.",
    "El organismo operador y el municipio están completos.",
    "No capturaste nombres, teléfonos, RFC ni datos personales de terceros.",
    "La empresa quedó guardada y puedes localizarla por su nombre.",
])
gate_box(doc, None, "Empresa y planta creadas y verificables en M1.")


# M2
h1(doc, "M2/M11 · Diagnósticos y fases", "Operación")
body(doc, " El diagnóstico es el objeto central del programa. Avanza por seis fases con gates de evidencia; cada transición se valida en el servidor. En el tablero Kanban cada tarjeta representa un diagnóstico y sus columnas corresponden a las fases.", "Flujo:")
bullets(doc, [
    "Abre Diagnósticos y localiza el folio de la empresa.",
    "Revisa el próximo hito y el semáforo de atraso (en tiempo, riesgo o atrasado).",
    "Abre «Ver plan y reprogramaciones» para consultar el historial.",
    "Si eres coordinación y existe justificación, solicita la reprogramación de un hito.",
])
image(doc, "guia-03-diagnosticos.png", 6.7)
caption(doc, "Listado de diagnósticos con folio, fase, próximo hito y semáforo de atraso.")
body(doc, f" La Figura 7 muestra el listado de diagnósticos y sus semáforos; abre el folio para revisar fases y reprogramaciones.")
body(doc, " La reprogramación exige una ficha del hito cerrada, una fecha nueva dentro del calendario de seis semanas y una justificación de al menos 20 caracteres. El servidor recalcula el semáforo: una reprogramación por causa de la empresa pasa a amarillo; dos o más del mismo hito pasan a rojo.", "Reprogramar un hito:")
image(doc, "guia-04-diagnostico-detalle.png", 6.7)
caption(doc, "Detalle del diagnóstico: formulario de reprogramación e historial de hitos.")
body(doc, f" En la Figura 8 se muestra la reprogramación con la ficha del hito y la justificación; el historial queda como evidencia.")
box(doc, "Regla de validación", "La fecha nueva no puede ser anterior a la original ni posterior al cierre de las seis semanas. La reprogramación no crea fichas de bitácora: la ficha del hito debe existir y estar cerrada. Si el botón está deshabilitado, revisa el rol o la conexión.", "F5EFEA", WINE)


field_checklist(doc, [
    "El folio y la fase corresponden al diagnóstico correcto.",
    "El próximo hito y el semáforo reflejan la situación real.",
    "Si reprogramaste, existe una ficha del hito cerrada y una justificación de al menos 20 caracteres.",
    "Sabes qué gate falta para avanzar de fase.",
])
gate_box(doc, "Gates F2–F6", "Expediente validado y minuta R1; cada gate se libera con su entregable.", "Checklist layout R1 (F2), CAT R2 (F3), IIH V1 (F4), BHE R3 (F5) e IVOH R4 (F6).")


# M3
h1(doc, "M3 · Checklist documental", "Operación")
body(doc, " El checklist reúne los diez prerrequisitos del reporte. Cada documento se carga con URL prefirmada y queda registrado con folio, hash y nivel de exposición. La matriz de completitud se calcula con el servidor: no la edites manualmente.", "Flujo:")
bullets(doc, [
    "Abre Checklist y revisa el estado de cada requisito.",
    "Carga el documento en el formato solicitado (PDF, XLSX o imagen) y espera la confirmación.",
    "Verifica que el folio y el hash coincidan con el archivo cargado.",
    "Solicita la validación del gate al equipo técnico.",
])
fields_table(doc, [
    ("Tipo de documento", "Catálogo", "Layout, planos, parámetros, concesión, permiso, recibos, laboratorio, reporte, plan, bitácora u otro."),
    ("Archivo", "PDF / XLSX / imagen", "Tamaño máximo permitido por el módulo; sin contraseña ni enlaces externos."),
    ("Nivel de exposición", "Catálogo", "restringido_nda por defecto; no cambiar sin autorización."),
    ("Folio", "Generado por servidor", "No se captura ni se modifica desde el cliente."),
])
image(doc, "guia-05-checklist.png", 6.7)
caption(doc, "Checklist de evidencias (M3): estados por requisito y carga documental (vista sin evidencias cargadas en este ejemplo).")
body(doc, f" La Figura 9 muestra el checklist documental por requisito; sin hash y folio el documento no cuenta para la matriz 10/10.")
box(doc, "Validación crítica", "Un documento sin hash o con folio distinto no cuenta para la matriz 10/10. Los archivos con datos reales deben permanecer en el nivel restringido; nunca los publiques en un bucket abierto.", "F5EFEA", WINE)


field_checklist(doc, [
    "Los diez requisitos documentales tienen su estado actualizado.",
    "Cada archivo cargado tiene folio y hash verificables.",
    "El nivel de exposición sigue restringido_nda salvo autorización.",
    "Solicitaste la validación del gate F2 a quien corresponde.",
])
gate_box(doc, "Gate F2", "Checklist documental con layout validado en R1.", "La lista de cotejo (layout) debe estar validada_r1 para pasar a la fase 2.")


# M4-M6
h1(doc, "M4 · CAT digital", "Captura técnica")
body(doc, " El Cuestionario de Análisis Técnico (CAT) se responde por secciones A–H. Cada respuesta se guarda como borrador y el envío final se valida en el servidor. La validación R2 la realiza la coordinación.", "Flujo:")
bullets(doc, [
    "Selecciona el diagnóstico y abre el CAT.",
    "Responde cada pregunta; usa «No aplica» solo cuando la metodología lo permita.",
    "Revisa el progreso y guarda el borrador.",
    "Envía el CAT y espera la validación; el gate F3 permanece bloqueado hasta validado_r2.",
])
image(doc, "guia-06-cat.png", 6.7)
caption(doc, "Módulo CAT (M4). El avance se calcula por secciones y respuestas válidas.")
body(doc, f" En la Figura 10 se muestra el CAT por secciones A–H; guarda el borrador antes de enviar y espera la validación R2.")
box(doc, "Regla de validación", "No se puede validar el CAT si faltan respuestas obligatorias. El envío es idempotente: no repitas el clic; si hay error de red, espera y reintenta.", "F5EFEA", WINE)

field_checklist(doc, [
    "Las respuestas obligatorias están completas y revisadas.",
    "Usaste «No aplica» solo donde la metodología lo permite.",
    "Guardaste el borrador antes de enviar.",
    "El CAT quedó enviado y esperas validación R2; el gate F3 sigue bloqueado.",
])
gate_box(doc, "Gate F3", "CAT validado en R2.", "La fase 3 se libera cuando cat_estado = validado_r2.")

h1(doc, "M5 · Inventario IIH", "Captura técnica")
body(doc, " Registra los activos de infraestructura hidráulica por etapa, con folio, capacidad y verificación V1. Puedes capturar manualmente o importar una plantilla XLSX autorizada.", "Flujo:")
bullets(doc, [
    "Abre el inventario del diagnóstico y elige la etapa.",
    "Captura tipo de activo, tag, ubicación, capacidad y estado físico.",
    "Marca la verificación cuando el activo esté validado en campo.",
    "Revisa el resumen antes de continuar al BHE.",
])
image(doc, "guia-07-iih.png", 6.7)
caption(doc, "Inventario IIH (M5): acceso por diagnóstico y resumen de activos (vista inicial del módulo).")
body(doc, f" La Figura 11 presenta el inventario por etapa; cada activo necesita tipo, tag, capacidad y verificación V1.")
box(doc, "Regla de validación", "Un activo sin tag o sin capacidad no puede considerarse verificado. La importación XLSX rechaza fórmulas fuera de las columnas permitidas y archivos que no sean ZIP/XLSX válidos.", "F5EFEA", WINE)

field_checklist(doc, [
    "Cada activo tiene tipo, tag y capacidad.",
    "La verificación V1 corresponde a una revisión de campo.",
    "Si importaste XLSX, no hay fórmulas ni archivos rechazados pendientes.",
    "El resumen de activos es coherente antes de pasar al BHE.",
])
gate_box(doc, "Gate F4", "IIH verificado en V1, sin activos pendientes de verificación.", "La fase 4 exige que no existan activos con verificado_v1 = false.")

h1(doc, "M6 · Balance Hídrico Enriquecido (BHE)", "Captura técnica")
body(doc, " El BHE integra producción, consumos, descargas y calidad. La brecha hídrica se calcula contra la línea base y es el indicador principal del ahorro.", "Flujo:")
bullets(doc, [
    "Captura el periodo, días de operación y producción mensual.",
    "Registra caudales de entrada y salida por proceso.",
    "Completa DQO/DBO5 cuando aplique y valida el balance.",
    "Revisa la brecha: debe ser ≤ 10 % para el cierre del diagnóstico.",
])
image(doc, "guia-08-bhe.png", 6.0)
caption(doc, "Balance hídrico (M6): producción, caudales y brecha del periodo.")
body(doc, f" En la Figura {current_figure()} se ve el resumen del balance; la brecha y los caudales son la base para el IVOH y el reporte, no un cálculo del cliente.")
box(doc, "Límite crítico", "La brecha BHE debe ser ≤ 10 %. Si el resultado supera el límite, corrige las mediciones o documenta la justificación técnica antes de validar R3. Un balance sin evidencia no habilita el IVOH.", "FFE8E8", WINE)


field_checklist(doc, [
    "El periodo cubre doce meses y la producción está completa.",
    "Los caudales de entrada y salida están conciliados.",
    "La brecha BHE es ≤ 10 % o tiene justificación técnica documentada.",
    "El BHE está listo para validación R3; el gate F5 depende de ello.",
])
gate_box(doc, "Gate F5", "BHE validado en R3 y brecha ≤ 10 % o justificación documentada.", "La fase 5 se libera cuando el balance está validado_r3; un balance sin evidencia no habilita el IVOH.")


# M8
h1(doc, "M8 · Cuestionario IVOH por áreas", "Captura técnica")
body(doc, " El Índice de Valor de Optimización Hídrica (IVOH) se califica ahora con un cuestionario de 44 preguntas agrupadas en seis factores. Cada pregunta tiene una rúbrica de cuatro niveles y exige una evidencia verificable. El servidor calcula la calificación del factor, el IVOH y el semáforo; el cliente nunca calcula el índice.", "Qué cambió:")
bullets(doc, [
    "La captura manual de un puntaje por factor se sustituyó por 44 respuestas con rúbrica y evidencia.",
    "El progreso se muestra de forma global (n/44) y por factor (n de m).",
    "Puedes navegar libremente entre factores sin perder las respuestas ya guardadas.",
    "El checklist de coherencia R4 tiene cinco verificaciones y se marca una por una.",
    "La validación R4 requiere 44/44 respuestas, BHE validado en R3, ficha BIT-R4 cerrada y 5/5 verificaciones.",
])
image(doc, "guia-09-ivoh-list.png", 6.7)
caption(doc, "M8: listado de diagnósticos con IVOH vigente y acceso al cuestionario por áreas.")
body(doc, f" En la Figura 13 se muestra el listado de diagnósticos con IVOH vigente; entra al cuestionario por áreas.")
image(doc, "guia-10-ivoh-wizard.png", 6.7)
caption(doc, "M8: encabezado del diagnóstico, gates BHE R3/ficha R4, progreso global 9/44 y primer factor con rúbrica y evidencia.")
body(doc, f" La Figura 14 muestra el encabezado con gates, progreso 9/44 y primer factor; la evidencia se captura junto con el puntaje.")
t = doc.add_table(rows=1, cols=3)
t.style = "Table Grid"
for i, title in enumerate(("Factor", "Peso", "Preguntas")):
    c = t.rows[0].cells[i]
    c.text = ""
    rr = c.paragraphs[0].add_run(title)
    rr.bold = True
    rr.font.size = Pt(9)
    rr.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    shade(c, WINE_HEX)
for row in [
    ("F1 · Medición, datos y balance hídrico", "15 %", "7"),
    ("F2 · Intensidad y eficiencia del uso del agua", "20 %", "8"),
    ("F3 · Cumplimiento normativo y gestión regulatoria", "20 %", "7"),
    ("F4 · Potencial de circularidad y reúso", "20 %", "8"),
    ("F5 · Infraestructura y estado de los activos hídricos", "15 %", "8"),
    ("F6 · Gobernanza, capacidades y compromiso", "10 %", "6"),
]:
    cells = t.add_row().cells
    for i, value in enumerate(row):
        cells[i].text = value
        cells[i].paragraphs[0].runs[0].font.size = Pt(9)
        if i == 0:
            cells[i].paragraphs[0].runs[0].bold = True
doc.add_paragraph()
body(doc, " Abre el diagnóstico desde IVOH y revisa los dos gates antes de capturar. Si el BHE no está validado en R3, la captura se bloquea; si no existe una ficha BIT-R4 cerrada, se bloquea la validación. La lista de factores muestra el avance y la calificación calculada por el servidor.", "Flujo de captura:")
bullets(doc, [
    "Selecciona el diagnóstico y verifica los gates visibles.",
    "Elige un factor F1–F6; puedes avanzar o retroceder sin perder capturas.",
    "Abre «Ver rúbrica de cuatro niveles» y elige el puntaje 0–10 con su evidencia.",
    "Guarda puntaje y evidencia juntos; la evidencia es obligatoria y tiene un tope de 2,000 caracteres.",
    "Revisa el resumen del factor y continúa hasta completar 44/44.",
])
h2(doc, "Rúbrica, evidencia y progreso")
t = doc.add_table(rows=1, cols=3)
t.style = "Table Grid"
for i, title in enumerate(("Nivel", "Rango", "Uso esperado")):
    c = t.rows[0].cells[i]
    c.text = ""
    rr = c.paragraphs[0].add_run(title)
    rr.bold = True
    rr.font.size = Pt(9)
    rr.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    shade(c, WINE_HEX)
for row in [
    ("Incipiente", "0–2", "Sin práctica formalizada o sin evidencia."),
    ("Básico", "3–5", "Práctica parcial, evidencia incompleta."),
    ("Consolidado", "6–8", "Práctica documentada y verificada."),
    ("Referente", "9–10", "Práctica medida, conciliada y replicable."),
]:
    cells = t.add_row().cells
    for i, value in enumerate(row):
        cells[i].text = value
        cells[i].paragraphs[0].runs[0].font.size = Pt(9)
        if i == 0:
            cells[i].paragraphs[0].runs[0].bold = True
doc.add_paragraph()
box(doc, "Evidencia y privacidad", "La evidencia debe permitir localizar el documento, medición u observación (por ejemplo, DOC-001). No captures nombres, teléfonos, correos, RFC ni datos personales. El sistema guarda puntaje y evidencia juntos; si falta uno, el botón Guardar permanece deshabilitado.", "F5EFEA", WINE)
h2(doc, "Checklist de coherencia R4")
body(doc, " Antes de validar, revisa las cinco verificaciones de la Tabla 12 del Instructivo IVOH. Cada marca registra usuario y timestamp; el botón Validar IVOH permanece deshabilitado hasta tener 44/44 respuestas, 5/5 verificaciones y una ficha BIT-R4 cerrada.", "Verificaciones:")
bullets(doc, [
    "Coherencia entre puntaje y rúbrica.",
    "Contradicciones entre preguntas.",
    "Coincidencia del traslado de la calificación.",
    "Consistencia del IVOH con el perfil de la empresa.",
    "Datos generales completos y consistentes.",
])
image(doc, "guia-11-ivoh-checklist.png", 5.8)
caption(doc, "M8: checklist R4 con marcas de usuario/fecha y resumen de requisitos para validar.")
body(doc, f" En la Figura 15 se muestra el checklist R4 con marcas de usuario/fecha; completa 44/44 y 5/5 antes de validar.")
body(doc, " Al validar, el servidor publica el IVOH, el semáforo y la gráfica radial por factor. La vista pasa a solo lectura: las respuestas, la evidencia y las marcas R4 ya no se pueden editar. Si el acta R4 ya existe, cualquier intento de modificar los checks se rechaza en el servidor.", "Después de R4:")
box(doc, "Regla de oro", "El IVOH definitivo lo calcula el servidor al validar R4. No intentes cambiar el puntaje desde el cliente ni reutilizar una ficha R4 de otro diagnóstico. La validación es idempotente y deja traza de pregunta, rúbrica, evidencia y verificaciones.", "FFE8E8", WINE)

image(doc, "guia-20-post-r4.png", 6.7)
caption(doc, "M8 post-R4: IVOH 5.8, semáforo textual y gráfica radial de los seis factores; edición bloqueada.")
body(doc, f" La Figura {current_figure()} muestra el resultado ya validado; las respuestas y evidencias quedan en solo lectura y el servidor calculó el IVOH.")
field_checklist(doc, [
    "Las 44 respuestas tienen puntaje y evidencia verificable.",
    "Cada puntaje es coherente con la rúbrica y con la evidencia.",
    "Las cinco verificaciones R4 están marcadas y la ficha BIT-R4 está cerrada.",
    "Validaste R4 y la vista quedó en solo lectura.",
])
gate_box(doc, "Gate F6", "IVOH validado en R4 y acta R4 con seis factores.", "La fase 6 se libera cuando existe una evaluación validada_r4; el cálculo definitivo es del servidor.")


# M10
h1(doc, "M10 · Bitácora operativa", "Operación")
body(doc, " La bitácora documenta acuerdos, hallazgos, participantes y evidencias de cada visita. El cierre debe realizarse dentro de las 24 horas posteriores a la reunión.", "Flujo:")
bullets(doc, [
    "Abre la bitácora del diagnóstico y selecciona la ficha del hito.",
    "Registra participantes, acuerdos y hallazgos.",
    "Adjunta fotografías o documentos de respaldo.",
    "Cierra la ficha dentro de las 24 h; el temporizador se detiene al cerrar.",
])
image(doc, "guia-12-bitacora.png", 6.7)
caption(doc, "Bitácora (M10): fichas por hito y temporizador de cierre; el detalle de R2–R5 continúa al desplazar la vista.")
body(doc, f" La Figura 17 muestra las fichas de bitácora y el temporizador; cierra cada ficha dentro de 24 h.")
box(doc, "Límite crítico", "El cierre de la bitácora debe ocurrir en ≤ 24 h. Una ficha vencida bloquea el gate correspondiente y puede afectar el semáforo del diagnóstico. La bitácora cerrada no se edita: se corrige con una ficha nueva.", "FFE8E8", WINE)


field_checklist(doc, [
    "La ficha corresponde al hito, fecha y diagnóstico correctos.",
    "Participantes, acuerdos y hallazgos están registrados sin datos personales innecesarios.",
    "La ficha se cerró dentro de las 24 h posteriores a la reunión.",
    "Si la ficha ya estaba cerrada, no intentaste editarla: usa una ficha nueva.",
])
gate_box(doc, None, "Bitácoras del diagnóstico cerradas en ≤ 24 h y evidencias asociadas.")


# M7
h1(doc, "M7 · Muestreo y cadena de custodia", "Operación")
body(doc, " El módulo registra muestras, transferencias y resultados de laboratorio. Cada muestra requiere tres transferencias firmadas para que el dictamen NOM sea válido.", "Flujo:")
bullets(doc, [
    "Planifica la muestra y registra punto, tipo y caudal.",
    "Completa las tres transferencias de custodia con firma y secuencia.",
    "Carga los resultados de laboratorio y su norma de referencia.",
    "Verifica el dictamen y la evidencia antes de cerrar.",
])
image(doc, "guia-13-muestras.png", 6.7)
caption(doc, "Muestreo (M7): acceso a muestras y cadena de custodia (vista inicial del módulo).")
body(doc, f" La Figura 18 muestra el acceso a muestras y custodia; verifica las tres transferencias antes del dictamen.")
box(doc, "Regla crítica", "Se requieren 3 firmas de custodia por muestra. Sin las tres transferencias el sistema bloquea el dictamen y el parámetro no cuenta para NOM. No sustituyas muestras ni firmas sin autorización.", "FFE8E8", WINE)
field_checklist(doc, [
    "La muestra tiene punto, tipo y caudal registrados.",
    "Las tres transferencias de custodia están firmadas y en secuencia.",
    "Los resultados de laboratorio tienen norma de referencia.",
    "El dictamen y la evidencia están verificados.",
])
gate_box(doc, None, "Cadena de custodia 3/3, resultados de laboratorio y dictamen verificables.")


# M9
h1(doc, "M9 · Reporte ejecutivo, aceptación y Plan de Acción", "Cierre")
body(doc, " El reporte se emite solo cuando la matriz de completitud está 10/10, la ficha R5 está cerrada y el checklist de aceptación de los Términos de Referencia está 13/13. El PDF se genera en el servidor, se calcula su hash SHA-256 y se conserva en R2 con folio -R1. El módulo NOM-151 (EF-13) ya está desplegado, pero permanece deshabilitado (NOM151_ENABLED=false) hasta la activación institucional; la firma se aplica solo cuando el flag esté habilitado y exista contrato PSC.", "Flujo de emisión:")
bullets(doc, [
    "Revisa la matriz 10/10 y los faltantes.",
    "Completa el checklist de aceptación TdR §2.5: 13 criterios.",
    "Verifica que la ficha BIT-R5 esté cerrada.",
    "Solicita la emisión y descarga el PDF desde la URL prefirmada.",
    "Consulta el historial del reporte; el módulo NOM-151 está desplegado pero la firma permanece deshabilitada (NOM151_ENABLED=false) hasta la activación institucional.",
])
image(doc, "guia-14-reporte.png", 6.7)
caption(doc, "M9: consolidado por marco, matriz de completitud y acceso a la emisión.")
body(doc, f" La Figura {current_figure()} resume el diagnóstico antes de emitir; revisa la matriz 10/10 y el checklist TdR 13/13 antes de solicitar el PDF.")
h2(doc, "Checklist de aceptación TdR §2.5")
body(doc, " La matriz 10/10 no se sustituye: el checklist es una condición adicional. Cada criterio se marca con usuario y fecha; el reporte no se emite mientras falte uno. Si intentas emitir, el servidor responde 409 con la lista de criterios pendientes y la interfaz los muestra.", "Criterios:")
bullets(doc, [
    "1. Portada y firmas de los cuatro participantes · PDF firmado.",
    "2. Objeto, alcance de 12 meses y versión del instrumento IVOH.",
    "3. Resumen ejecutivo ≤ 2 cuartillas con IVOH, radial, hallazgos y cartera.",
    "4. Antecedentes: empresa, planta, proceso y fuentes/destino de descargas.",
    "5. Análisis sectorial con SCIAN y fuentes oficiales públicas.",
    "6. Metodología: fases, V1–V3, R1–R5, documentación y muestreo.",
    "7. Balance hídrico con diagrama, volúmenes, calidad y brecha.",
    "8. Laboratorio: custodia, informe acreditado y norma aplicable.",
    "9. Cumplimiento: concesiones, permisos, descarga y viabilidad de reúso.",
    "10. Evaluación IVOH: 44 preguntas, ficha de 6 factores, cálculo, semáforo y radial.",
    "11. Conclusiones verificables (máximo seis) con riesgos y oportunidades.",
    "12. Plan de Acción priorizado con ficha, ahorro, CAPEX/OPEX, retorno e indicadores.",
    "13. Anexos I–V (y VI en su caso) rotulados y referenciados.",
])
image(doc, "guia-15-reporte-aceptacion.png", 4.2)
caption(doc, "M9: checklist de aceptación TdR §2.5, estado n/13 y botón Emitir deshabilitado mientras falte un criterio.")
body(doc, f" La Figura 20 muestra el checklist de aceptación TdR con el estado n/13; el botón Emitir sigue deshabilitado mientras falte un criterio.")
box(doc, "Matriz 10/10 + 13/13", "Sin matriz 10/10, R5 cerrada y 13/13 criterios no se puede emitir. La emisión es idempotente: si ya existe un folio, la plataforma devuelve el documento y una URL nueva, sin generar un PDF duplicado. El módulo NOM-151 (EF-13) está desplegado; la firma permanece deshabilitada (NOM151_ENABLED=false) hasta la activación institucional y el contrato PSC.", "F5EFEA", WINE)
h2(doc, "Ficha de acción priorizada")
body(doc, " El Plan de Acción traduce el diagnóstico en acciones con prioridad, indicador, meta y responsable por rol. El editor de la ficha está en la vista del Plan/Gantt; los campos nuevos se muestran también en la tabla accesible y en la exportación.", "Campos de la ficha:")
fields_table(doc, [
    ("Prioridad", "alta / media / baja", "Ordena la cartera; no altera el Gantt ni la dependencia FS/SS."),
    ("Indicador", "Texto", "Indicador de verificación; incluye línea base y frecuencia en la descripción."),
    ("Meta", "Texto", "Resultado verificable y fecha objetivo."),
    ("Responsable (rol)", "Texto · máximo 80 caracteres", "Área o rol responsable; máximo 80 caracteres (migración m61/P1); no capturar nombres ni datos personales."),
])
image(doc, "guia-16-plan.png", 6.7)
caption(doc, "M9: Plan de Acción Gantt con línea base, fechas actuales y ficha priorizada.")
image(doc, "guia-17-plan-editor.png", 5.5)
caption(doc, "M9: editor de la ficha de acción (prioridad, indicador, meta y responsable_rol).")
body(doc, f" La Figura 21 muestra el Plan de Acción; la Figura 22 muestra el editor de la ficha. Revisa el responsable_rol de máximo 80 caracteres.")
h2(doc, "Fuentes oficiales TdR §5.8")
body(doc, " El catálogo de fuentes oficiales está disponible en M9 para el equipo técnico. La empresa no puede consultarlo desde la plataforma y el catálogo no ejecuta scraping ni descarga datos: sólo orienta la búsqueda en portales públicos.", "Fuentes principales:")
t = doc.add_table(rows=1, cols=3)
t.style = "Table Grid"
for i, title in enumerate(("Fuente", "Dependencia", "Uso en el reporte")):
    c = t.rows[0].cells[i]
    c.text = ""
    rr = c.paragraphs[0].add_run(title)
    rr.bold = True
    rr.font.size = Pt(9)
    rr.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    shade(c, WINE_HEX)
for row in [
    ("SCIAN; Censos Económicos; DENUE; EMIM/BIE; ETEF", "INEGI", "Clasificación, tamaño, presencia, coyuntura y comercio exterior"),
    ("Data México", "Secretaría de Economía", "Contexto económico y comparación"),
    ("Datos abiertos", "IMSS", "Empleo formal del subsector"),
    ("SINA; Estadísticas del Agua; REPDA; SIGA", "CONAGUA", "Contexto hídrico, uso industrial, concesiones y cuenca"),
    ("RETC e INECC", "SEMARNAT", "Descargas y presión regulatoria"),
    ("Programa Estatal de Desarrollo", "Gobierno de Tamaulipas", "Prioridades sectoriales estatales"),
]:
    cells = t.add_row().cells
    for i, value in enumerate(row):
        cells[i].text = value
        cells[i].paragraphs[0].runs[0].font.size = Pt(8.5)
        if i == 0:
            cells[i].paragraphs[0].runs[0].bold = True
doc.add_paragraph()
box(doc, "Trazabilidad de fuentes", "Cada dato del reporte se cita con institución, producto, periodo, unidad y fecha de consulta. La ausencia de un dato se declara como limitación; no se imputan ni extrapolan cifras. El catálogo no expone URLs ejecutables ni contenido propietario.", "F5EFEA", WINE)
field_checklist(doc, [
    "La matriz está 10/10 y el checklist TdR está 13/13.",
    "La ficha BIT-R5 está cerrada y el Plan de Acción está firmado.",
    "La ficha de acción usa responsable_rol de máximo 80 caracteres y sin datos personales.",
    "El PDF tiene folio -R1 y hash; la constancia NOM-151 se consulta cuando el módulo esté habilitado.",
])
gate_box(doc, "Requisitos de emisión", "Reporte ejecutivo emitido con folio -R1 y Plan de Acción firmado.", "Matriz 10/10, R5 cerrada y TdR 13/13; NOM-151 desplegado pero deshabilitado (NOM151_ENABLED=false) hasta activación institucional.")


# M12
h1(doc, "M12 · Aula MD-OHI e insignias", "Programa")
body(doc, " El Aula ofrece módulos de formación y un examen final. Al aprobar, el participante recibe una insignia Open Badges 3.0 verificable y puede consultar su folio y hash.", "Flujo:")
bullets(doc, [
    "Entra a Aula y revisa los módulos disponibles.",
    "Completa las lecciones y el examen cuando esté habilitado.",
    "Consulta el resultado y descarga la insignia OB3.",
    "Comparte el folio de verificación; no publiques el JSON de la insignia con datos personales.",
])
image(doc, "guia-18-aula.png", 6.0)
caption(doc, "Aula MD-OHI (M12): módulos, examen y acceso a la vitrina de insignias.")
body(doc, f" La Figura {current_figure()} muestra el Aula; el examen se califica en el servidor y la insignia se emite una sola vez aprobada, con verificación pública por folio.")
box(doc, "Regla de validación", "El examen se califica en el servidor. En el alcance MVP no hay límite de reintentos; cada intento queda auditado. La insignia se emite una vez aprobado y su verificación es pública mediante folio, sin exponer datos personales.", "F5EFEA", WINE)
field_checklist(doc, [
    "Revisaste los módulos disponibles y el estado del examen.",
    "El examen se calificó en el servidor y cada intento quedó auditado.",
    "La insignia OB3 se emite una sola vez aprobada y su folio es verificable.",
    "No compartiste el JSON de la insignia con datos personales.",
])
gate_box(doc, None, "Insignia OB3 emitida una vez aprobado el examen y verificable por folio.")


# M13
h1(doc, "M13 · Tablero institucional CAP-01…04", "Dirección")
image(doc, "guia-19-indicadores.png", 4.2)
caption(doc, "M13: tarjetas CAP-01…04 y desglose por corredor/sector con k-anonimato (k ≥ 3).")
body(doc, f" La Figura {current_figure()} presenta los agregados institucionales; los grupos con menos de 3 empresas se suprimen y no deben intentar reidentificarse.")
body(doc, " El tablero institucional presenta indicadores agregados y anonimizados para la toma de decisiones. Solo se muestran grupos con al menos 3 empresas distintas; los grupos pequeños se suprimen para proteger la identidad de las plantas.", "Flujo:")
bullets(doc, [
    "Abre Informes desde el menú Programa.",
    "Revisa CAP-01 cobertura, CAP-02 impacto hídrico, CAP-03 cumplimiento y CAP-04 academia.",
    "Usa el desglose por municipio/corredor y sector para el análisis territorial.",
    "Exporta CSV o JSON solo para uso institucional autorizado.",
])
box(doc, "Privacidad", "El tablero no expone razón social, RFC, IDs de empresa, coordenadas ni valores crudos por planta. Los roles autorizados son coordinación SRHDS, administración institucional y observador (el catálogo reconoce el perfil directivo cuando esté asignado). Nunca intentes reidentificar una planta a partir de un grupo pequeño.", "F5EFEA", TEAL)



field_checklist(doc, [
    "El tablero muestra solo grupos con al menos 3 empresas (k ≥ 3).",
    "No intentas reidentificar una planta a partir de un grupo pequeño.",
    "Revisaste CAP-01…04 y el desglose territorial autorizado.",
    "La exportación CSV/JSON es solo para uso institucional autorizado.",
])
gate_box(doc, None, "Tablero CAP-01…04 con k-anonimato y exportación institucional autorizada.")


h1(doc, "Mapa de módulos y roles", "Referencia rápida")
body(doc, " Esta tabla resume qué hace cada módulo, qué rol lo opera y qué evidencia deja en el expediente. Úsala para ubicar una tarea o para explicar el alcance a la empresa antes de la reunión R1.", "Para qué sirve:")
t = doc.add_table(rows=1, cols=4)
t.style = "Table Grid"
for i, title in enumerate(("Módulo", "Propósito", "Rol principal", "Evidencia")):
    c = t.rows[0].cells[i]
    c.text = ""
    rr = c.paragraphs[0].add_run(title)
    rr.bold = True
    rr.font.size = Pt(8.5)
    rr.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    shade(c, WINE_HEX)
for row in [
    ("M1", "Empresa y planta", "Coordinación", "Razón social y domicilio"),
    ("M2/M11", "Diagnóstico, fases e hitos", "Coordinación", "Kanban y reprogramaciones"),
    ("M3", "Checklist documental", "Equipo técnico", "Documentos con folio/hash"),
    ("M4", "CAT digital", "Equipo técnico", "Respuestas del cuestionario"),
    ("M5", "Inventario IIH", "Equipo técnico", "Activos y verificación V1"),
    ("M6", "Balance Hídrico Enriquecido", "Equipo técnico", "12 meses de flujo y brecha"),
    ("M7", "Muestreo y custodia", "Equipo técnico", "Cadena de custodia 3/3 y laboratorio"),
    ("M8", "Cuestionario IVOH por áreas", "Coordinación/equipo", "44 preguntas, evidencia y R4"),
    ("M9", "Reporte, aceptación y Plan", "Coordinación", "PDF, checklist 13/13 y Gantt"),
    ("M10", "Bitácora operativa", "Coordinación/equipo", "Fichas V1–V3 y R1–R5"),
    ("M12", "Aula e insignias", "Participantes", "Examen y OB3"),
    ("M13", "Tablero institucional", "Dirección/observador", "CAP-01…04 agregados"),
]:
    cells = t.add_row().cells
    for i, value in enumerate(row):
        cells[i].text = value
        cells[i].paragraphs[0].runs[0].font.size = Pt(8.5)
        if i == 0:
            cells[i].paragraphs[0].runs[0].bold = True
            cells[i].paragraphs[0].runs[0].font.color.rgb = WINE
doc.add_paragraph()

h1(doc, "Glosario y criterios de evidencia", "Anexo A")
glossary = [
    ("IVOH", "Índice de Valor de Optimización Hídrica; se calcula con 44 preguntas y seis factores."),
    ("Rúbrica", "Descriptor de cuatro niveles (0–2, 3–5, 6–8, 9–10) que orienta el puntaje."),
    ("Evidencia", "Documento, medición u observación que permite verificar una respuesta; no es una opinión."),
    ("BHE", "Balance Hídrico Enriquecido de doce meses; su brecha no debe superar 10 %."),
    ("R4", "Reunión de validación del IVOH; incluye cinco verificaciones de coherencia."),
    ("Acta R4", "Snapshot inmutable de seis evaluaciones y del IVOH validado."),
    ("TdR", "Términos de Referencia del Reporte de Diagnóstico MD-OHI."),
    ("Aceptación", "Lista de 13 criterios del TdR §2.5 que se suman a la matriz 10/10."),
    ("Ficha de acción", "Acción priorizada con indicador, meta, ahorro, CAPEX/OPEX, retorno y responsable."),
    ("Fuente oficial", "Producto público de INEGI, CONAGUA, SEMARNAT, IMSS, Secretaría de Economía o Gobierno de Tamaulipas."),
    ("PII", "Dato personal identificable; no debe capturarse en evidencia, fichas, notas ni bitácoras."),
    ("k-anonimato", "Regla de M13: no se muestran grupos con menos de 3 empresas."),
]
gt = doc.add_table(rows=1, cols=2)
gt.style = "Table Grid"
gt.alignment = WD_TABLE_ALIGNMENT.CENTER
gt.autofit = False
for i, title in enumerate(("Término", "Definición")):
    c = gt.rows[0].cells[i]
    c.text = ""
    rr = c.paragraphs[0].add_run(title)
    rr.bold = True
    rr.font.size = Pt(11)
    rr.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    shade(c, WINE_HEX)
    set_cell_margins(c, 50, 50, 80, 80)
for idx, (term, definition) in enumerate(glossary):
    cells = gt.add_row().cells
    cells[0].text = ""
    rr = cells[0].paragraphs[0].add_run(term)
    rr.bold = True
    rr.font.size = Pt(11)
    rr.font.color.rgb = WINE
    cells[1].text = ""
    dr = cells[1].paragraphs[0].add_run(definition)
    dr.font.size = Pt(11)
    for c in cells:
        set_cell_margins(c, 40, 40, 80, 80)
        if idx % 2 == 0:
            shade(c, CREAM)
doc.add_paragraph()

h1(doc, "Buenas prácticas de evidencia y privacidad", "Anexo B")
body(doc, " La calidad del diagnóstico depende de la evidencia, no del volumen de texto. Una referencia breve, localizable y sin datos personales vale más que una captura extensa. Aplica estas reglas en M4–M9 y en la bitácora.", "Principio:")
bullets(doc, [
    "Usa un identificador estable (folio, documento, medición, foto) y describe dónde se localiza.",
    "No pegues nombres, correos, teléfonos, RFC, CURP, coordenadas de personas ni datos de salud.",
    "Una evidencia por pregunta es suficiente; si requiere varias, sepáralas con punto y coma.",
    "No inventes cifras ni extrapoles datos oficiales; si falta un dato, declara la limitación.",
    "Cita la fuente con institución, producto, periodo y unidad; registra la fecha de consulta.",
    "En M8, el puntaje debe ser coherente con la rúbrica y con la evidencia; R4 revisa esa coherencia.",
    "En M9, distingue matriz 10/10 (documentos) de checklist 13/13 (aceptación editorial).",
])
box(doc, "Qué no hacer", "No subas expedientes con datos reales a entornos de prueba; no compartas tu sesión; no uses la evidencia para almacenar información comercial sensible sin autorización. La plataforma aplica RLS por tenant, pero la responsabilidad de la captura es del equipo.", "FFE8E8", WINE)

h1(doc, "Checklist de cierre del expediente", "Anexo C")
body(doc, " Antes de la reunión R5 y de solicitar la emisión, revisa esta lista con la coordinación. Cada punto debe tener evidencia localizable en la plataforma.", "Cierre:")
bullets(doc, [
    "Empresa y planta creadas en M1, con domicilio y organismo operador.",
    "Diagnóstico en fase 6, con hitos y reprogramaciones justificadas.",
    "Checklist documental completo y documentos con folio/hash.",
    "CAT validado en R2 y sin respuestas obligatorias pendientes.",
    "IIH verificado en V1, con activos y capacidades consistentes.",
    "BHE de 12 meses validado en R3 y brecha ≤ 10 % o justificación documentada.",
    "Muestras con cadena de custodia 3/3 y resultados de laboratorio.",
    "Bitácoras V1–V3 y R1–R5 cerradas dentro de 24 h.",
    "Cuestionario IVOH 44/44, evidencia por pregunta, checklist R4 5/5 y acta validada.",
    "Plan de Acción con fichas priorizadas, responsables por rol e indicadores.",
    "Matriz 10/10 y checklist de aceptación TdR 13/13.",
    "Ficha R5 cerrada, PDF emitido con folio -R1 y SHA-256 verificado.",
])
box(doc, "Antes de emitir", "Si cualquiera de los puntos anteriores falta, no fuerces la emisión: el servidor devolverá 409 y la lista de pendientes. Corrige la causa, vuelve a validar y conserva la trazabilidad de la corrección.", "F5EFEA", WINE)

# Anexo
# B4: la solución rápida abre en página nueva.
h1(doc, "Solución rápida de bloqueos", "Anexo D")
problems = [
    ("No puedo iniciar sesión", "Verifica correo institucional y 2FA. Si el error persiste, contacta a la Coordinación SRHDS; no compartas tu contraseña."),
    ("No aparece mi organización", "La organización se toma del token. Cierra sesión, vuelve a entrar y confirma que el alta de usuario esté activa."),
    ("El botón de emisión está deshabilitado", "La matriz no está 10/10, falta R5, el checklist TdR no está 13/13, no eres coordinación o estás sin conexión. Revisa los faltantes y los criterios pendientes."),
    ("La reprogramación no se guarda", "Falta la ficha del hito cerrada, la justificación tiene menos de 20 caracteres o la fecha sale del calendario de seis semanas."),
    ("El balance BHE supera 10 %", "Revisa caudales y unidades; corrige las mediciones o documenta la justificación. No fuerces la validación."),
    ("El dictamen de laboratorio está bloqueado", "Faltan transferencias de custodia firmadas. Completa las 3 firmas y vuelve a intentar."),
    ("El IVOH no me deja validar R4", "Faltan respuestas con evidencia (44/44), BHE validado R3, ficha BIT-R4 cerrada o las 5 verificaciones R4. Revisa el progreso y el checklist."),
    ("El checklist de aceptación no pasa de 13/13", "El catálogo exige los 13 criterios y el reporte no puede estar ya emitido. Si el reporte se emitió, el checklist queda inmutable."),
    ("Trabajo sin conexión", "CAT requiere conexión para abrir el formulario y cargar el banco; no hay banco de preguntas offline. Si la red falla con el formulario ya cargado, la respuesta se encola y sincroniza, sin gates offline. BHE, IIH y el resto de formularios requieren conexión. Emisión de reporte, reprogramación, M7, M12, M13 y NOM-151 también."),
    ("Incidencia operativa / continuidad", "Para coordinación y UCI, consulta el Runbook de Operación (docs/09-Runbook-de-Operacion-HIDRIA-ECT.md): despliegue, WAF, Auth y restauración. Al reportar conserva folio del diagnóstico, hora del error y mensaje exacto; no envíes capturas con datos personales ni credenciales."),
    ("La tabla institucional no muestra mi grupo", "El grupo tiene menos de 3 empresas y fue suprimido por k-anonimato. Es el comportamiento esperado de privacidad."),
]
for title, text in problems:
    p = doc.add_paragraph()
    r = p.add_run("• " + title + ": ")
    r.bold = True
    r.font.color.rgb = WINE
    p.add_run(text)
    p.paragraph_format.space_after = Pt(2)

doc.add_paragraph()
box(doc, "Soporte", "Coordina cualquier incidencia con la Coordinación SRHDS y el equipo UCI. Conserva el folio del diagnóstico, la hora del error y el mensaje exacto; no envíes capturas con datos personales ni credenciales. Para operación y continuidad, consulta el Runbook de Operación (docs/09).", "F5EFEA", TEAL)
# B9 · Historial de versiones (Anexo D)
h1(doc, "Historial de versiones", "Anexo E")
body(doc, " El historial registra los cambios de contenido y de diseño de la guía. La versión vigente es la 1.2 (diciembre de 2026); las versiones anteriores se conservan como antecedente.", "Control de versiones:")
vt = doc.add_table(rows=4, cols=4)
vt.style = "Table Grid"
vt.alignment = WD_TABLE_ALIGNMENT.CENTER
for i, title in enumerate(("Versión", "Fecha", "Cambios", "Responsable")):
    c = vt.rows[0].cells[i]
    c.text = ""
    rr = c.paragraphs[0].add_run(title)
    rr.bold = True
    rr.font.size = Pt(11)
    rr.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    shade(c, WINE_HEX)
    set_cell_margins(c, 50, 50, 80, 80)
for idx, row in enumerate([
    ("v1.0", "2026-12-05", "Versión inicial de la Guía Práctica del Usuario: recorrido de seis semanas, módulos M0–M13, anexos y capturas sintéticas.", "Equipo UCI · SRHDS"),
    ("v1.1", "2026-12-06", "Actualización U1–U4: IVOH de 44 preguntas y 6 factores, EF-06 v2, TdR 13/13, ficha de acción, fuentes y tema visual institucional; capturas regeneradas.", "Equipo UCI · SRHDS"),
    ("v1.2", "2026-12-23", "Acceso a producción y nota de entorno piloto; instalación/actualización PWA y notificaciones; límite de 80 caracteres de responsable_rol (m61); NOM-151 desplegado/deshabilitado; nomenclatura IVOH; rediseño visual, figuras, gates, mini-checklists y control de versiones.", "Equipo UCI · SRHDS"),
], start=1):
    cells = vt.rows[idx].cells
    for i, value in enumerate(row):
        cells[i].text = ""
        rr = cells[i].paragraphs[0].add_run(value)
        rr.font.size = Pt(11)
        if i == 0:
            rr.bold = True
            rr.font.color.rgb = WINE
        set_cell_margins(cells[i], 40, 40, 80, 80)
        if idx % 2 == 0:
            shade(cells[i], CREAM)
box(doc, "Ratificación del PO", "El cambio de denominación del IVOH a «Índice de Valor de Optimización Hídrica» se registra para ratificación del Product Owner, conforme a la MD-OHI. Cualquier ajuste posterior se anota en este historial.", "F5EFEA", WINE)
doc.add_paragraph()
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("HIDRIA · Guía Práctica del Usuario v1.2 · SRHDS · UCI")
r.font.size = Pt(8)
r.font.color.rgb = RGBColor(0x99, 0x99, 0x99)
r.italic = True

def enforce_min_font(document, minimum: float = 11.0):
    def fix_paragraph(paragraph, default_font: str = "Calibri"):
        paragraph.paragraph_format.widow_control = True
        for run in paragraph.runs:
            if run.font.size is None or run.font.size.pt < minimum:
                run.font.size = Pt(minimum)
            if not run.font.name:
                run.font.name = default_font

    for paragraph in document.paragraphs:
        heading = paragraph.style is not None and paragraph.style.name.startswith("Heading")
        fix_paragraph(paragraph, "Montserrat" if heading else "Calibri")
    for table in document.tables:
        for row in table.rows:
            row._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))
            for cell in row.cells:
                for paragraph in cell.paragraphs:
                    fix_paragraph(paragraph, "Calibri")
    for section in document.sections:
        for part in (section.header, section.footer):
            for paragraph in part.paragraphs:
                fix_paragraph(paragraph, "Montserrat")


enforce_min_font(doc, 11.0)

OUT.parent.mkdir(parents=True, exist_ok=True)
doc.save(OUT)
print(f"OK {OUT} ({OUT.stat().st_size} bytes)")
