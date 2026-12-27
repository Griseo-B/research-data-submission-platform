# -*- coding: utf-8 -*-
"""输出权威模型摘要，供项目报告撰写核对。"""
import importlib.util
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('spec_model', ROOT / 'build' / 'spec_model.py')
M = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M)

print('STATS', M.stats())
print('\nTABLES BY GROUP')
groups = {}
for t in M.TABLES:
    groups.setdefault(t.get('grp', '?'), []).append(t)
for g in sorted(groups):
    print('[' + g + ']')
    for t in groups[g]:
        pks = [c['n'] for c in t['cols'] if c.get('pk')]
        fks = [fk['col'] + '->' + fk.get('ref_table', '') for fk in t.get('fk', [])]
        uqs = ['+'.join(u) for u in t.get('uq', [])]
        idxs = ['+'.join(i[0]) if isinstance(i[0], (list, tuple)) else '+'.join(i) for i in t.get('idx', [])]
        print('  %-22s %-16s cols=%2d pk=%s uq=%s fk=%s idx=%s' % (t['name'], t['cn'], len(t['cols']), ','.join(pks), uqs, fks, idxs))
print('\nTOTAL TABLES', len(M.TABLES))

print('\nIMAGES')
for p in sorted((ROOT / 'figures').rglob('*.png')):
    try:
        with Image.open(p) as im:
            print('  %-44s %sx%s %.1fKB' % (str(p.relative_to(ROOT)), im.width, im.height, p.stat().st_size / 1024))
    except Exception as exc:
        print('  ERR', p, exc)
