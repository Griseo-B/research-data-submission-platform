# -*- coding: utf-8 -*-
"""交付文档结构自检：分节方向、图片尺寸、表格总宽、空段落、字数。"""
import os
import sys

from docx import Document
from docx.shared import Cm

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = ['01-项目任务书.docx', '02-概念结构设计与ER图.docx',
        '03-逻辑结构设计.docx', '04-功能界面设计说明.docx']

for f in DOCS:
    path = os.path.join(ROOT, 'docs', f)
    d = Document(path)
    secs = []
    for s in d.sections:
        w = s.page_width.cm if s.page_width else 0
        secs.append('横向' if w > 21.5 else '纵向')
    usable = 15.6
    worst = []
    for ti, t in enumerate(d.tables, 1):
        total = 0.0
        for c in t.rows[0].cells:
            total += (c.width.cm if c.width else 0)
        if total > usable + 0.6:
            worst.append((ti, round(total, 2)))
    pics = []
    for sh in d.inline_shapes:
        pics.append((round(sh.width.cm, 2), round(sh.height.cm, 2)))
    empty = sum(1 for p in d.paragraphs if not p.text.strip())
    over = sorted(set(round(w, 2) for w, h in pics if w > usable + 0.05))
    print('%-30s 页边距可用宽 %.1fcm | 分节 %s' % (f, usable, '、'.join(secs)))
    print('   表格 %-3d 超宽表 %s' % (len(d.tables), worst if worst else '无'))
    print('   图片 %-3d 超宽图 %s | 尺寸 %s' % (len(pics), over if over else '无',
                                          sorted(set(pics))[:6]))
    print('   段落 %-4d 空段落 %-3d 字数 %d' % (len(d.paragraphs), empty,
                                          sum(len(p.text) for p in d.paragraphs)))
    print()
