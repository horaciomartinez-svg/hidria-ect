"""Genera la Guía Práctica del Usuario HIDRIA v1.0 (.docx).

Entradas: capturas sintéticas en docs/guia_usuario/capturas/.
Salida: docs/guia_usuario/HIDRIA_Guia_Usuario_v1.0.docx.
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
OUT = ROOT / "docs" / "guia_usuario" / "HIDRIA_Guia_Usuario_v1.0.docx"

WINE = RGBColor(0xA6, 0x23, 0x37)
GOLD = RGBColor(0xD5, 0xAB, 0x7C)
TEAL = RGBColor(0x1A, 0x1A, 0x1A)
CREAM = "F5EFEA"
WINE_HEX = "A62337"
GOLD_HEX = "D5AB7C"
TEAL_HEX = "1A1A1A"
AMBER_HEX = "F5EFEA"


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
    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = True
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


def caption(doc, text: str):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(text)
    r.italic = True
    r.font.size = Pt(8.5)
    r.font.color.rgb = RGBColor(0x66, 0x66, 0x66)


def h1(doc, text: str, kicker: str | None = None):
    if kicker:
        p = doc.add_paragraph()
        r = p.add_run(kicker.upper())
        r.font.size = Pt(8)
        r.font.bold = True
        r.font.color.rgb = GOLD
        r.font.name = "Montserrat"
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.keep_with_next = True
    p = doc.add_heading(level=1)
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
    parts = sorted(CAP.glob(f"{stem}-[0-9].png"))
    paths = parts if parts else [CAP / name]
    for index, path in enumerate(paths):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        shape = p.add_run().add_picture(str(path), width=Inches(5.8 if parts else width_inches))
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
cp.created = __import__("datetime").datetime(2026, 12, 5, 9, 0, 0)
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
p.paragraph_format.space_before = Pt(36)
r = p.add_run("Tamaulipas, México — Diciembre de 2026")
r.font.name = "Montserrat"
r.font.size = Pt(11)
r.font.color.rgb = RGBColor(0x59, 0x59, 0x59)

# CONTENIDO
doc.add_page_break()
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
doc.add_page_break()

# FLUJO / CRONOGRAMA OFICIAL MD-OHI (Manual §7 y Taller, 6 semanas)
h1(doc, "El recorrido en seis semanas", "Cronograma MD-OHI")
body(doc, " El diagnóstico se ejecuta en un máximo de seis semanas naturales, con tres visitas de campo (semanas 2, 3 y 5) y cinco reuniones con la empresa (R1, R2, R3, R4 y R5). Cada semana cierra con un entregable verificable que se integra al expediente. Fuente: Manual MD-OHI §7 y Taller de la Metodología; este cronograma prevalece sobre resúmenes previos.", "Ruta crítica:")
flow = [
    ("Semana 1", "Arranque y documentación: R1 (máx. 2 h), entrega de los 5 documentos básicos, envío del CAT y acuerdo de calendario.", "M1, M2, M3, M4", "Expediente validado y minuta R1."),
    ("Semana 2", "Análisis documental y Campo I: gabinete, visita V1 (1 jornada), verificación del inventario, R2.", "M2, M3, M4, M5, M10", "Registro de visita V1 y cuestionario."),
    ("Semana 3", "Campo II: visita V2 (1 jornada), medición de caudales, muestreo del efluente y cadena de custodia.", "M7, M10", "Mediciones y muestras en custodia."),
    ("Semana 4", "Balance y laboratorio: resultados, BHE de 12 meses, indicadores base y R3.", "M6, M7, M10", "Balance validado e informe preliminar."),
    ("Semana 5", "IVOH y alternativas: calificación de factores, cartera, visita V3 (½ jornada) y R4.", "M8, M9, M10", "IVOH calculado y cartera priorizada."),
    ("Semana 6", "Reporte y Plan de Acción: integración del reporte, Gantt, R5 y firma del plan.", "M9, M10", "Reporte y Plan de Acción firmados."),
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
box(doc, "Reglas de la ruta", "El reporte no se emite sin matriz 10/10; la bitácora cierra en ≤ 24 h; la brecha del BHE no debe superar 10 %. Las visitas V1, V2 y V3 y las reuniones R1–R5 son hitos del expediente.", "F5EFEA", WINE)
doc.add_page_break()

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



doc.add_page_break()

# ACCESO
h1(doc, "Acceso y dashboard", "M0 · Inicio")
body(doc, " Abre la URL institucional de HIDRIA, captura tu correo y contraseña, y completa el 2FA si tu cuenta lo requiere. Al ingresar verás el panel de inicio con el estado de tu organización y los módulos habilitados según tu rol.", "Inicio de sesión:")
image(doc, "guia-00-login.png", 6.7)
caption(doc, "Pantalla de acceso institucional. No introduzcas credenciales personales fuera del dominio autorizado.")
body(doc, " El panel muestra la sesión verificada, la organización y los módulos disponibles. Desde la barra superior puedes cambiar de organización (si tienes acceso a más de una), revisar notificaciones y cerrar sesión.", "Dashboard:")
image(doc, "guia-01-dashboard.png", 6.7)
caption(doc, "Panel de inicio: estado de sesión, organización y acceso a los módulos M1–M13.")
box(doc, "2FA y sesión", "Si el 2FA está activo, el acceso solicita el código de tu aplicación autenticadora. No cierres la pestaña durante la validación: el token se renueva automáticamente.", "F5EFEA", TEAL)



doc.add_page_break()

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
box(doc, "Validación crítica", "No uses datos personales de terceros en el nombre de la planta. Una empresa con RFC o razón social duplicada debe revisarse con la Coordinación antes de crear un segundo registro.", "F5EFEA", WINE)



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
body(doc, " La reprogramación exige una ficha del hito cerrada, una fecha nueva dentro del calendario de seis semanas y una justificación de al menos 20 caracteres. El servidor recalcula el semáforo: una reprogramación por causa de la empresa pasa a amarillo; dos o más del mismo hito pasan a rojo.", "Reprogramar un hito:")
image(doc, "guia-04-diagnostico-detalle.png", 6.7)
caption(doc, "Detalle del diagnóstico: formulario de reprogramación e historial de hitos.")
box(doc, "Regla de validación", "La fecha nueva no puede ser anterior a la original ni posterior al cierre de las seis semanas. La reprogramación no crea fichas de bitácora: la ficha del hito debe existir y estar cerrada. Si el botón está deshabilitado, revisa el rol o la conexión.", "F5EFEA", WINE)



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
box(doc, "Validación crítica", "Un documento sin hash o con folio distinto no cuenta para la matriz 10/10. Los archivos con datos reales deben permanecer en el nivel restringido; nunca los publiques en un bucket abierto.", "F5EFEA", WINE)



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
box(doc, "Regla de validación", "No se puede validar el CAT si faltan respuestas obligatorias. El envío es idempotente: no repitas el clic; si hay error de red, espera y reintenta.", "F5EFEA", WINE)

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
box(doc, "Regla de validación", "Un activo sin tag o sin capacidad no puede considerarse verificado. La importación XLSX rechaza fórmulas fuera de las columnas permitidas y archivos que no sean ZIP/XLSX válidos.", "F5EFEA", WINE)

h1(doc, "M6 · Balance Hídrico Enriquecido (BHE)", "Captura técnica")
body(doc, " El BHE integra producción, consumos, descargas y calidad. La brecha hídrica se calcula contra la línea base y es el indicador principal del ahorro.", "Flujo:")
bullets(doc, [
    "Captura el periodo, días de operación y producción mensual.",
    "Registra caudales de entrada y salida por proceso.",
    "Completa DQO/DBO5 cuando aplique y valida el balance.",
    "Revisa la brecha: debe ser ≤ 10 % para el cierre del diagnóstico.",
])
image(doc, "guia-08-bhe.png", 6.7)
caption(doc, "Balance hídrico (M6): producción, caudales y brecha del periodo.")
box(doc, "Límite crítico", "La brecha BHE debe ser ≤ 10 %. Si el resultado supera el límite, corrige las mediciones o documenta la justificación técnica antes de validar R3. Un balance sin evidencia no habilita el IVOH.", "FFE8E8", WINE)



# M8
h1(doc, "M8 · Índice IVOH", "Captura técnica")
body(doc, " El Índice de Valor de Oportunidad Hídrica (IVOH) resume el desempeño del sitio. Se calcula a partir del BHE, los factores y la cartera de alternativas; el semáforo indica el nivel de oportunidad.", "Flujo:")
bullets(doc, [
    "Verifica que el BHE esté validado antes de abrir el IVOH.",
    "Revisa los factores y el puntaje calculado por el servidor.",
    "Consulta el semáforo y las recomendaciones asociadas.",
    "Adjunta la evidencia de cierre en la bitácora R4.",
])
image(doc, "guia-09-ivoh.png", 6.7)
caption(doc, "IVOH (M8): puntaje, semáforo y factores de oportunidad.")
box(doc, "Regla de validación", "No se puede calcular el IVOH sin BHE validado (R3). El resultado es informativo hasta que la coordinación cierre R4; no modifiques el puntaje desde el cliente.", "F5EFEA", WINE)

# M10
h1(doc, "M10 · Bitácora operativa", "Operación")
body(doc, " La bitácora documenta acuerdos, hallazgos, participantes y evidencias de cada visita. El cierre debe realizarse dentro de las 24 horas posteriores a la reunión.", "Flujo:")
bullets(doc, [
    "Abre la bitácora del diagnóstico y selecciona la ficha del hito.",
    "Registra participantes, acuerdos y hallazgos.",
    "Adjunta fotografías o documentos de respaldo.",
    "Cierra la ficha dentro de las 24 h; el temporizador se detiene al cerrar.",
])
image(doc, "guia-10-bitacora.png", 6.7)
caption(doc, "Bitácora (M10): fichas por hito y temporizador de cierre; el detalle de R2–R5 continúa al desplazar la vista.")
box(doc, "Límite crítico", "El cierre de la bitácora debe ocurrir en ≤ 24 h. Una ficha vencida bloquea el gate correspondiente y puede afectar el semáforo del diagnóstico. La bitácora cerrada no se edita: se corrige con una ficha nueva.", "FFE8E8", WINE)



# M7
h1(doc, "M7 · Muestreo y cadena de custodia", "Operación")
body(doc, " El módulo registra muestras, transferencias y resultados de laboratorio. Cada muestra requiere tres transferencias firmadas para que el dictamen NOM sea válido.", "Flujo:")
bullets(doc, [
    "Planifica la muestra y registra punto, tipo y caudal.",
    "Completa las tres transferencias de custodia con firma y secuencia.",
    "Carga los resultados de laboratorio y su norma de referencia.",
    "Verifica el dictamen y la evidencia antes de cerrar.",
])
image(doc, "guia-11-muestras.png", 6.7)
caption(doc, "Muestreo (M7): acceso a muestras y cadena de custodia (vista inicial del módulo).")
box(doc, "Regla crítica", "Se requieren 3 firmas de custodia por muestra. Sin las tres transferencias el sistema bloquea el dictamen y el parámetro no cuenta para NOM. No sustituyas muestras ni firmas sin autorización.", "FFE8E8", WINE)

doc.add_page_break()

# M9
h1(doc, "M9 · Reporte ejecutivo y Plan de Acción", "Cierre")
body(doc, " El reporte solo se emite cuando la matriz está 10/10 y la ficha R5 está cerrada. El PDF se genera en el servidor, se calcula su hash SHA-256 para verificar integridad y se conserva en R2 con folio -R1. La firma electrónica NOM-151 se aplica solo cuando el flag institucional está habilitado (en Piloto permanece pendiente).", "Flujo:")
bullets(doc, [
    "Revisa la matriz de completitud y los faltantes.",
    "Abre Reporte, confirma la empresa y el folio del diagnóstico.",
    "Solicita la emisión; descarga el PDF desde la URL prefirmada.",
    "Consulta el historial de emisiones y la constancia NOM-151 cuando esté habilitada.",
])
image(doc, "guia-12-reporte.png", 6.7)
caption(doc, "M9: consolidado por marco; la constancia NOM-151 y el historial aparecen en las secciones siguientes de la misma vista.")
body(doc, " El Plan de Acción traduce el diagnóstico en acciones con responsable y fechas. El Gantt compara la línea base con la fecha actual (reprogramaciones EF-12), muestra dependencias FS/SS y calcula el avance real.", "Plan de Acción Gantt:")
image(doc, "guia-13-plan.png", 6.7)
caption(doc, "Plan de Acción (M9): cronograma, línea base y avance; la tabla de dependencias continúa en la misma vista.")
box(doc, "Matriz 10/10", "Sin matriz 10/10 y R5 cerrada no se puede emitir el reporte. La emisión es idempotente: si ya existe un folio, la plataforma devuelve el documento y una URL nueva; no genera un PDF duplicado. La firma NOM-151 permanece deshabilitada hasta la activación institucional (NOM151_ENABLED=false).", "F5EFEA", WINE)



# M12
h1(doc, "M12 · Aula MD-OHI e insignias", "Programa")
body(doc, " El Aula ofrece módulos de formación y un examen final. Al aprobar, el participante recibe una insignia Open Badges 3.0 verificable y puede consultar su folio y hash.", "Flujo:")
bullets(doc, [
    "Entra a Aula y revisa los módulos disponibles.",
    "Completa las lecciones y el examen cuando esté habilitado.",
    "Consulta el resultado y descarga la insignia OB3.",
    "Comparte el folio de verificación; no publiques el JSON de la insignia con datos personales.",
])
image(doc, "guia-14-aula.png", 6.7)
caption(doc, "Aula MD-OHI (M12): módulos, examen y acceso a la vitrina de insignias.")
box(doc, "Regla de validación", "El examen se califica en el servidor. En el alcance MVP no hay límite de reintentos; cada intento queda auditado. La insignia se emite una vez aprobado y su verificación es pública mediante folio, sin exponer datos personales.", "F5EFEA", WINE)

doc.add_page_break()

# M13
h1(doc, "M13 · Tablero institucional CAP-01…04", "Dirección")
image(doc, "guia-15-indicadores.png", 5.8)
caption(doc, "M13: tarjetas CAP-01…04 y desglose por corredor/sector con k-anonimato (k ≥ 3).")
body(doc, " El tablero institucional presenta indicadores agregados y anonimizados para la toma de decisiones. Solo se muestran grupos con al menos 3 empresas distintas; los grupos pequeños se suprimen para proteger la identidad de las plantas.", "Flujo:")
bullets(doc, [
    "Abre Informes desde el menú Programa.",
    "Revisa CAP-01 cobertura, CAP-02 impacto hídrico, CAP-03 cumplimiento y CAP-04 academia.",
    "Usa el desglose por municipio/corredor y sector para el análisis territorial.",
    "Exporta CSV o JSON solo para uso institucional autorizado.",
])
box(doc, "Privacidad", "El tablero no expone razón social, RFC, IDs de empresa, coordenadas ni valores crudos por planta. Los roles autorizados son coordinación SRHDS, administración institucional y observador (el catálogo reconoce el perfil directivo cuando esté asignado). Nunca intentes reidentificar una planta a partir de un grupo pequeño.", "F5EFEA", TEAL)




# Anexo
h1(doc, "Solución rápida de bloqueos", "Anexo")
problems = [
    ("No puedo iniciar sesión", "Verifica correo institucional y 2FA. Si el error persiste, contacta a la Coordinación SRHDS; no compartas tu contraseña."),
    ("No aparece mi organización", "La organización se toma del token. Cierra sesión, vuelve a entrar y confirma que el alta de usuario esté activa."),
    ("El botón de emisión está deshabilitado", "La matriz no está 10/10, falta R5, no eres coordinación o estás sin conexión. Revisa los faltantes en la matriz."),
    ("La reprogramación no se guarda", "Falta la ficha del hito cerrada, la justificación tiene menos de 20 caracteres o la fecha sale del calendario de seis semanas."),
    ("El balance BHE supera 10 %", "Revisa caudales y unidades; corrige las mediciones o documenta la justificación. No fuerces la validación."),
    ("El dictamen de laboratorio está bloqueado", "Faltan transferencias de custodia firmadas. Completa las 3 firmas y vuelve a intentar."),
    ("Trabajo sin conexión", "CAT requiere conexión para abrir el formulario y cargar el banco; no hay banco de preguntas offline. Si la red falla con el formulario ya cargado, la respuesta se encola y sincroniza, sin gates offline. BHE, IIH y el resto de formularios requieren conexión. Emisión de reporte, reprogramación, M7, M12, M13 y NOM-151 también."),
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
box(doc, "Soporte", "Coordina cualquier incidencia con la Coordinación SRHDS y el equipo UCI. Conserva el folio del diagnóstico y la hora del error; no envíes capturas con datos personales ni credenciales.", "F5EFEA", TEAL)
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("HIDRIA · Guía Práctica del Usuario v1.0 · SRHDS · UCI")
r.font.size = Pt(8)
r.font.color.rgb = RGBColor(0x99, 0x99, 0x99)
r.italic = True

def enforce_min_font(document, minimum: float = 11.0):
    def fix_paragraph(paragraph, default_font: str = "Calibri"):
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
