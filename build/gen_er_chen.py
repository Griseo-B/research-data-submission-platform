# -*- coding: utf-8 -*-
"""概念 E-R 图（Chen 记号）渲染：固定坐标 + neato -n2，保证版面可控、可复现。
坐标以 graphviz 惯例为准：y 轴向上，单位 pt。
"""
import io
import os
import subprocess
import sys

DOT = r'E:\Graphviz\bin\dot.exe'
FONT = 'Microsoft YaHei'
ER = 'figures/er'

C_ENT, C_ENT_B = '#dbeafe', '#1d4ed8'
C_REL, C_REL_B = '#fde68a', '#b45309'
C_ATTR, C_ATTR_B = '#ffffff', '#94a3b8'
C_EDGE = '#475569'

# 每个实体：id, 显示名, 中心点, 属性列表(第一个为主键，加下划线), 属性摆放方位, 是否弱实体
FIG1 = dict(
    name='er-concept-1-org',
    entities=[
        ('e_inst', '研究所', (600, 780), ['所代码', '所名称', '状态'], 'L', False),
        ('e_person', '人员', (600, 450), ['工号', '姓名', '人员类别', '在所状态'], 'L', False),
        ('e_acc', '账号', (1080, 450), ['账号ID', '登录名', '账号状态'], 'R', False),
        ('e_role', '角色', (600, 110), ['角色代码', '角色名称'], 'R', False),
    ],
    rels=[
        ('r_belong', '隶属于', (600, 615), ('e_person', 'N'), ('e_inst', '1'), []),
        ('r_acc', '拥有账号', (840, 450), ('e_person', '1'), ('e_acc', '1'), []),
        ('r_role', '担任', (600, 280), ('e_person', 'M'), ('e_role', 'N'), ['授予时间', '撤销时间']),
    ],
)

FIG2 = dict(
    name='er-concept-2-paper',
    entities=[
        ('e_person', '人员', (280, 480), ['人员ID', '姓名', '人员类别'], 'L', False),
        ('e_paper', '论文', (820, 500), ['论文ID', '标题', '公开级别', '投稿状态'], 'T', False),
        ('e_mat', '科研材料', (1400, 500), ['材料名称', '材料类型'], 'T', False),
        ('e_ver', '材料版本', (1400, 120), ['版本号', '文件名', 'SHA-256', '访问级别'], 'L', True),
    ],
    rels=[
        ('r_owner', '负责', (520, 640), ('e_person', '1'), ('e_paper', 'N'), []),
        ('r_sign', '署名', (520, 500), ('e_person', 'M'), ('e_paper', 'N'),
         [('作者顺序', 'U'), ('是否通讯', 'U2')]),
        ('r_maint', '授权维护', (520, 360), ('e_person', 'M'), ('e_paper', 'N'),
         [('授权范围', 'D')]),
        ('r_contain', '包含', (1110, 500), ('e_paper', '1'), ('e_mat', 'N'), []),
        ('r_hasver', '拥有版本', (1400, 310), ('e_mat', '1'), ('e_ver', 'N'), []),
    ],
)

FIG3 = dict(
    name='er-concept-3-batch',
    entities=[
        ('e_paper', '论文', (620, 830), ['论文ID'], 'L', False),
        ('e_batch', '汇交批次', (620, 590), ['批次序号', '批次状态'], 'L', False),
        ('e_snap', '论文信息快照', (1010, 660), ['标题快照', '公开级别快照'], 'R', True),
        ('e_sub', '送审单', (1010, 460), ['提交时间', '审核结论'], 'R', True),
        ('e_ba', '作者名单', (620, 330), ['作者顺序', '作者类型'], 'L', True),
        ('e_conf', '确认记录', (1010, 220), ['确认状态', '操作时间', '意见/理由'], 'R', True),
    ],
    rels=[
        ('r_open', '发起', (620, 710), ('e_paper', '1'), ('e_batch', 'N'), []),
        ('r_freeze', '冻结', (815, 625), ('e_batch', '1'), ('e_snap', '1'), []),
        ('r_submit', '送审', (815, 525), ('e_batch', '1'), ('e_sub', '1'), []),
        ('r_list', '列入', (620, 460), ('e_batch', '1'), ('e_ba', 'N'), []),
        ('r_confirm', '确认', (815, 275), ('e_ba', '1'), ('e_conf', '1'), []),
    ],
)

FIG4 = dict(
    name='er-concept-4-exp',
    entities=[
        ('e_exp', '实验任务', (360, 720), ['实验名称', '评价指标'], 'L', False),
        ('e_run', '实验运行', (360, 430), ['运行参数', '软件环境', '运行状态'], 'L', False),
        ('e_res', '实验结果', (360, 150), ['图表编号', '结论'], 'L', True),
        ('e_ver', '材料版本', (980, 430), ['版本号', '材料类型', '访问级别'], 'B', False),
        ('e_req', '访问申请', (950, 780), ['申请理由', '申请状态'], 'L', False),
        ('e_grant', '访问授权', (1420, 620), ['生效时间', '失效时间'], 'R', True),
    ],
    rels=[
        ('r_task', '设计', (360, 575), ('e_exp', '1'), ('e_run', 'N'), []),
        ('r_out', '产出', (360, 290), ('e_run', '1'), ('e_res', 'N'), []),
        ('r_use', '引用', (670, 430), ('e_run', 'N'), ('e_ver', '1'), ['代码/数据/日志版本']),
        ('r_resver', '结果文件', (670, 290), ('e_res', 'N'), ('e_ver', '1'), []),
        ('r_apply', '申请', (980, 605), ('e_ver', '1'), ('e_req', 'N'), []),
        ('r_approve', '审批通过', (1200, 700), ('e_req', '1'), ('e_grant', '1'), []),
        ('r_scope', '授权范围', (1200, 525), ('e_grant', 'N'), ('e_ver', '1'), []),
    ],
)

FIGS = [FIG1, FIG2, FIG3, FIG4]

AX, AY = 190, 82  # 属性间距


def attr_pos(center, side, n):
    cx, cy = center
    out = []
    for i in range(n):
        k = (n - 1) / 2.0 - i  # 属性自上而下按定义顺序排列
        if side == 'L':
            out.append((cx - AX - 40, cy + k * AY * 1.15))
        elif side == 'R':
            out.append((cx + AX + 40, cy + k * AY * 1.15))
        elif side == 'T':
            out.append((cx + k * AX * 1.10, cy + 205))
        else:
            out.append((cx + k * AX * 1.10, cy - 205))
    return out


def build(fig):
    L = []
    L.append('  graph [splines=line, fontname="%s", bgcolor="white", pad=0.35, margin=0];' % FONT)
    L.append('  node [fontname="%s", fontsize=12];' % FONT)
    L.append('  edge [fontname="%s", fontsize=10, color="%s", penwidth=1.1];' % (FONT, C_EDGE))

    for eid, label, pos, attrs, side, weak in fig['entities']:
        L.append('  %s [label=<<B>%s</B>>, shape=box, style="filled", fillcolor="%s", color="%s",'
                 ' penwidth=2.0, fontsize=13%s, pos="%d,%d!"];'
                 % (eid, label, C_ENT, C_ENT_B, ', peripheries=2' if weak else '', pos[0], pos[1]))
        for i, (ap, a) in enumerate(zip(attr_pos(pos, side, len(attrs)), attrs)):
            aid = f'a_{eid}_{i}'
            txt = f'<U>{a}</U>' if i == 0 else a
            L.append('  %s [label=<%s>, shape=ellipse, style="filled", fillcolor="%s", color="%s",'
                     ' fontsize=11, pos="%d,%d!"];' % (aid, txt, C_ATTR, C_ATTR_B, ap[0], ap[1]))
            L.append('  %s -- %s [color="%s", penwidth=0.9];' % (eid, aid, C_ATTR_B))

    ENTPOS = {e[0]: e[2] for e in fig['entities']}
    DIRS = {'R': (200, 62), 'L': (-200, 62), 'U': (110, 92), 'U2': (250, 92), 'D': (110, -92)}

    for rid, label, pos, (e1, c1), (e2, c2), attrs in fig['rels']:
        L.append('  %s [label=<<B>%s</B>>, shape=diamond, style="filled", fillcolor="%s", color="%s",'
                 ' penwidth=1.6, fontsize=11, pos="%d,%d!"];' % (rid, label, C_REL, C_REL_B, pos[0], pos[1]))
        L.append('  %s -- %s;' % (e1, rid))
        L.append('  %s -- %s;' % (rid, e2))
        # 基数标注：钉在"实体 → 联系"连线 45% 处，避免多条平行联系的标注挤在实体边
        for k, (en, card) in enumerate(((e1, c1), (e2, c2))):
            ex, ey = ENTPOS[en]
            lx = ex + 0.45 * (pos[0] - ex)
            ly = ey + 0.45 * (pos[1] - ey) + (14 if k else -14)
            L.append('  c_%s_%d [label=<%s>, shape=plaintext, fontsize=11, fontcolor="#b45309",'
                     ' pos="%d,%d!"];' % (rid, k, card, lx, ly))
        for i, item in enumerate(attrs):
            a, d = item if isinstance(item, tuple) else (item, 'R')
            dx, dy = DIRS[d]
            ap = (pos[0] + dx, pos[1] + dy - i * 62)
            if d in ('L',):
                ap = (pos[0] + dx, pos[1] - dy + i * 62)
            aid = f'a_{rid}_{i}'
            L.append('  %s [label=<%s>, shape=ellipse, style="filled", fillcolor="%s", color="%s",'
                     ' fontsize=10, pos="%d,%d!"];' % (aid, a, C_ATTR, C_REL_B, ap[0], ap[1]))
            L.append('  %s -- %s [style=dashed, color="%s", penwidth=0.9];' % (rid, aid, C_REL_B))
    return '\n'.join(L)


def main():
    os.makedirs(ER, exist_ok=True)
    for fig in FIGS:
        body = build(fig)
        src = 'graph "%s" {\n%s\n}\n' % (fig['name'], body)
        dotpath = 'build/%s.dot' % fig['name']
        io.open(dotpath, 'w', encoding='utf-8').write(src)
        png = os.path.join(ER, fig['name'] + '.png')
        subprocess.run([DOT, '-Tpng', '-Gdpi=160', '-Kneato', '-n2', '-o', png, dotpath], check=True)
        print('->', png)


if __name__ == '__main__':
    main()
