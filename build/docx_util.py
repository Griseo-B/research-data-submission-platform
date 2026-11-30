# -*- coding: utf-8 -*-
"""python-docx 通用排版工具：中文字体、标题、表格、图注、横向分节。
所有文档统一由此模块产出，保证格式一致（字号/行距/表头底色/编号）。
"""
from docx import Document
from docx.enum.section import WD_SECTION, WD_ORIENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

SONG = '宋体'
HEI = '黑体'
KAI = '楷体'
MONO = 'Consolas'
BLUE = RGBColor(0x1F, 0x3A, 0x5F)
GRAY = RGBColor(0x59, 0x59, 0x59)
HDR_FILL = 'DCE6F1'
TEXT_W_CM = 15.5          # 纵向 A4 版心宽（21.0 - 2.8 - 2.6 = 15.6，留 0.1 余量）


def set_font(run, name=SONG, size=None, bold=None, color=None, italic=None):
    run.font.name = name
    rpr = run._element.get_or_add_rPr()
    rf = rpr.find(qn('w:rFonts'))
    if rf is None:
        rf = OxmlElement('w:rFonts')
        rpr.append(rf)
    rf.set(qn('w:ascii'), name)
    rf.set(qn('w:hAnsi'), name)
    rf.set(qn('w:eastAsia'), name)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.font.bold = bold
    if italic is not None:
        run.font.italic = italic
    if color is not None:
        run.font.color.rgb = color
    return run


def new_doc(title=None, subtitle=None):
    doc = Document()
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21.0), Cm(29.7)
    sec.top_margin, sec.bottom_margin = Cm(2.5), Cm(2.5)
    sec.left_margin, sec.right_margin = Cm(2.8), Cm(2.6)
    st = doc.styles['Normal']
    st.font.name = SONG
    st.font.size = Pt(10.5)
    st.element.rPr.rFonts.set(qn('w:eastAsia'), SONG)
    pf = st.paragraph_format
    pf.line_spacing = 1.5
    pf.space_before = Pt(0)
    pf.space_after = Pt(2)
    if title:
        cover(doc, title, subtitle)
    # 页脚页码
    footer_p = sec.footer.paragraphs[0]
    footer_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = footer_p.add_run()
    fld = OxmlElement('w:fldSimple')
    fld.set(qn('w:instr'), 'PAGE')
    footer_p._p.append(fld)
    set_font(run, SONG, 9, color=GRAY)
    return doc


def cover(doc, title, subtitle=None):
    for _ in range(4):
        doc.add_paragraph()
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(p.add_run(title), HEI, 26, bold=True, color=BLUE)
    if subtitle:
        p2 = doc.add_paragraph()
        p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p2.paragraph_format.space_before = Pt(10)
        set_font(p2.add_run(subtitle), HEI, 14, color=GRAY)
    for _ in range(6):
        doc.add_paragraph()
    for line in ('课程名称：数据库系统概论',
                 '项目名称：科研论文原始数据汇交管理平台',
                 '文档版本：V1.0（阶段性交付）',
                 '编写日期：2026 年 11 月'):
        p3 = doc.add_paragraph()
        p3.alignment = WD_ALIGN_PARAGRAPH.CENTER
        set_font(p3.add_run(line), SONG, 12)
    doc.add_page_break()


def h(doc, text, level=1, page_break=False):
    if page_break:
        doc.add_page_break()
    p = doc.add_heading(level=level)
    p.paragraph_format.space_before = Pt(14 if level == 1 else 10)
    p.paragraph_format.space_after = Pt(6)
    set_font(p.add_run(text), HEI, {1: 16, 2: 13.5, 3: 12}.get(level, 11), bold=True, color=BLUE)
    return p


def p(doc, text, indent=True, size=10.5, bold=False, align=None, space_after=2):
    par = doc.add_paragraph()
    if indent:
        par.paragraph_format.first_line_indent = Pt(size * 2)
    par.paragraph_format.space_after = Pt(space_after)
    if align == 'center':
        par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    segs = text.split('**')
    for i, seg in enumerate(segs):
        if seg:
            set_font(par.add_run(seg), SONG, size, bold=(bold or i % 2 == 1))
    return par


def bullet(doc, text, level=0):
    par = doc.add_paragraph(style='List Bullet')
    par.paragraph_format.left_indent = Pt(24 + level * 18)
    par.paragraph_format.space_after = Pt(2)
    segs = text.split('**')
    for i, seg in enumerate(segs):
        if seg:
            set_font(par.add_run(seg), SONG, 10.5, bold=(i % 2 == 1))
    return par


def num(doc, text):
    par = doc.add_paragraph(style='List Number')
    par.paragraph_format.left_indent = Pt(26)
    par.paragraph_format.space_after = Pt(2)
    segs = text.split('**')
    for i, seg in enumerate(segs):
        if seg:
            set_font(par.add_run(seg), SONG, 10.5, bold=(i % 2 == 1))
    return par


def code(doc, text):
    par = doc.add_paragraph()
    par.paragraph_format.left_indent = Pt(18)
    par.paragraph_format.space_before = Pt(4)
    par.paragraph_format.space_after = Pt(6)
    par.paragraph_format.line_spacing = 1.15
    for line in text.split('\n'):
        set_font(par.add_run(line), MONO, 9)
        par.add_run().add_break()
    return par


def _shade(cell, fill):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), fill)
    tcPr.append(shd)


def table(doc, header, rows, widths=None, size=9, align_center=None, header_fill=HDR_FILL):
    if widths:
        total = float(sum(widths))
        if total > TEXT_W_CM:            # 总宽超出版心时等比缩放，避免表格溢出页边距
            k = TEXT_W_CM / total
            widths = [round(w * k, 2) for w in widths]
    t = doc.add_table(rows=1, cols=len(header))
    t.style = 'Table Grid'
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    hdr = t.rows[0].cells
    for i, txt in enumerate(header):
        hdr[i].text = ''
        par = hdr[i].paragraphs[0]
        par.alignment = WD_ALIGN_PARAGRAPH.CENTER
        par.paragraph_format.space_after = Pt(0)
        set_font(par.add_run(str(txt)), HEI, size, bold=True)
        _shade(hdr[i], header_fill)
    for r in rows:
        cells = t.add_row().cells
        for i, txt in enumerate(r):
            cells[i].text = ''
            par = cells[i].paragraphs[0]
            par.paragraph_format.space_after = Pt(0)
            par.paragraph_format.line_spacing = 1.15
            if align_center and i in align_center:
                par.alignment = WD_ALIGN_PARAGRAPH.CENTER
            s = '' if txt is None else str(txt)
            segs = s.split('**')
            for j, seg in enumerate(segs):
                if seg:
                    set_font(par.add_run(seg), SONG, size, bold=(j % 2 == 1))
    if widths:
        for i, w in enumerate(widths):
            t.columns[i].width = Cm(w)          # 同时写 tblGrid，保证 Word 按此宽度固定排列
        for row in t.rows:
            for i, w in enumerate(widths):
                row.cells[i].width = Cm(w)
    # 表头重复
    trPr = t.rows[0]._tr.get_or_add_trPr()
    th = OxmlElement('w:tblHeader')
    trPr.append(th)
    return t


def caption(doc, text, kind='图'):
    par = doc.add_paragraph()
    par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    par.paragraph_format.space_before = Pt(2)
    par.paragraph_format.space_after = Pt(8)
    set_font(par.add_run(text), SONG, 9, color=GRAY)
    return par


def image(doc, path, width_cm=15.5, cap=None):
    par = doc.add_paragraph()
    par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    par.paragraph_format.space_before = Pt(4)
    par.paragraph_format.space_after = Pt(0)
    par.add_run().add_picture(path, width=Cm(width_cm))
    if cap:
        caption(doc, cap)
    return par


def landscape(doc):
    """插入横向页新分节，返回新 section。"""
    sec = doc.add_section(WD_SECTION.NEW_PAGE)
    sec.orientation = WD_ORIENT.LANDSCAPE
    sec.page_width, sec.page_height = Cm(29.7), Cm(21.0)
    sec.top_margin, sec.bottom_margin = Cm(2.0), Cm(2.0)
    sec.left_margin, sec.right_margin = Cm(2.0), Cm(2.0)
    return sec


def portrait(doc):
    sec = doc.add_section(WD_SECTION.NEW_PAGE)
    sec.orientation = WD_ORIENT.PORTRAIT
    sec.page_width, sec.page_height = Cm(21.0), Cm(29.7)
    sec.top_margin, sec.bottom_margin = Cm(2.5), Cm(2.5)
    sec.left_margin, sec.right_margin = Cm(2.8), Cm(2.6)
    return sec


def toc(doc, entries):
    """手工目录（避免 Word 域更新问题，答辩打印友好）。"""
    h(doc, '目  录', 1)
    for text, page, lvl in entries:
        par = doc.add_paragraph()
        par.paragraph_format.left_indent = Pt(0 if lvl == 1 else 20)
        par.paragraph_format.space_after = Pt(4)
        par.paragraph_format.tab_stops.add_tab_stop(Cm(15.2), 2, 1)  # 右对齐 + 点线
        set_font(par.add_run(text), HEI if lvl == 1 else SONG, 11 if lvl == 1 else 10.5,
                 bold=(lvl == 1))
        set_font(par.add_run('\t' + str(page)), SONG, 10.5)
    doc.add_page_break()
