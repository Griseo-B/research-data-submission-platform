# -*- coding: utf-8 -*-
"""把 DOCX 的段落和表格导出为纯文本，便于核对内容。"""
import sys
from pathlib import Path
from docx import Document


def main():
    src = Path(sys.argv[1])
    out = Path(sys.argv[2])
    doc = Document(str(src))
    lines = []
    for index, para in enumerate(doc.paragraphs):
        text = para.text.strip()
        if text:
            lines.append('P%03d [%s] %s' % (index, para.style.name, text))
    for index, table in enumerate(doc.tables):
        lines.append('')
        lines.append('=== TABLE %02d ===' % index)
        for row in table.rows:
            cells = []
            for cell in row.cells:
                cells.append(cell.text.replace('\n', ' / ').strip())
            lines.append(' | '.join(cells))
    out.write_text('\n'.join(lines) + '\n', encoding='utf-8')
    print('written ' + str(out) + ' (' + str(len(lines)) + ' lines)')
    print('tables=' + str(len(doc.tables)) + ' paragraphs=' + str(len(doc.paragraphs)))


if __name__ == '__main__':
    main()
