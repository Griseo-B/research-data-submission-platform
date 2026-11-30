# -*- coding: utf-8 -*-
"""交付物自检：统计各文档的段落/表格/图片/分节数量，确认无空文档、图片确实嵌入。"""
import glob
import os
from docx import Document
from openpyxl import load_workbook
from pptx import Presentation

for f in sorted(glob.glob('docs/*.docx')) + sorted(glob.glob('docs/*.pptx')):
    if f.endswith('.docx'):
        d = Document(f)
        chars = sum(len(p.text) for p in d.paragraphs)
        print('%-42s 段落%4d 表格%3d 图片%2d 分节%2d 正文字数%6d  %6.1f KB'
              % (os.path.basename(f), len(d.paragraphs), len(d.tables), len(d.inline_shapes),
                 len(d.sections), chars, os.path.getsize(f) / 1024))
    else:
        pr = Presentation(f)
        pics = sum(1 for s in pr.slides for sh in s.shapes if sh.shape_type == 13)
        txt = sum(len(sh.text_frame.text) for s in pr.slides for sh in s.shapes if sh.has_text_frame)
        print('%-42s 幻灯片%3d 图片%2d 文字%5d  %6.1f KB'
              % (os.path.basename(f), len(pr.slides), pics, txt, os.path.getsize(f) / 1024))

for f in sorted(glob.glob('docs/*.xlsx')):
    wb = load_workbook(f)
    print('%-42s 工作表%2d  %6.1f KB  %s'
          % (os.path.basename(f), len(wb.sheetnames), os.path.getsize(f) / 1024,
             ' '.join('%s(%d)' % (ws.title, ws.max_row - 1) for ws in wb)))
