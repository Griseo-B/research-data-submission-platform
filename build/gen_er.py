# -*- coding: utf-8 -*-
"""生成全部图：概念 E-R（4 张主题图）、总体关系图（crow's foot）、批次状态机、系统架构。
输出到 figures/ 与 figures/er/*.png
用法：python build/gen_er.py [chen|rel|state|arch|all]
"""
import io
import os
import subprocess
import sys

sys.path.insert(0, 'build')
import spec_model as M

DOT = r'E:\Graphviz\bin\dot.exe'
FONT = 'Microsoft YaHei'
OUT = 'figures'
ER = os.path.join(OUT, 'er')

# 配色（深蓝主色 + 灰蓝辅助，打印友好）
C_ENT = '#dbeafe'
C_ENT_BORDER = '#1d4ed8'
C_REL = '#fde68a'
C_REL_BORDER = '#b45309'
C_ATTR = '#ffffff'
C_ATTR_BORDER = '#94a3b8'
C_EDGE = '#475569'


def dot_file(name, body, engine='dot', extra='', kind='graph'):
    src = f'{kind} "{name}" {{\n{body}\n}}\n'
    path = os.path.join('build', name + '.dot')
    io.open(path, 'w', encoding='utf-8').write(src)
    png = os.path.join(ER, name + '.png')
    cmd = [DOT, '-Tpng', '-Gdpi=170', f'-K{engine}', '-o', png, path] + extra.split()
    subprocess.run(cmd, check=True)
    return png


# ---------------------------------------------------------------- 概念 E-R（Chen 记号）
FIGURES = [
    dict(
        name='er-concept-1-org', title='图 2-1  主题一：组织与权限',
        entities=[
            ('e_inst', '研究所', ['所代码', '所名称', '状态'], []),
            ('e_person', '人员', ['工号', '姓名', '人员类别', '在所状态'], []),
            ('e_acc', '账号', ['账号ID', '登录名', '账号状态'], []),
            ('e_role', '角色', ['角色代码', '角色名称'], []),
        ],
        rels=[
            ('r_belong', '隶属于', ('e_person', 'N'), ('e_inst', '1'), []),
            ('r_acc', '拥有账号', ('e_person', '1'), ('e_acc', '1'), []),
            ('r_role', '担任', ('e_person', 'M'), ('e_role', 'N'), ['授予时间', '撤销时间']),
        ],
    ),
    dict(
        name='er-concept-2-paper', title='图 2-2  主题二：论文与科研材料',
        entities=[
            ('e_paper', '论文', ['论文ID', '标题', '公开级别', '投稿状态'], []),
            ('e_person', '人员', ['姓名', '人员类别'], []),
            ('e_mat', '科研材料', ['材料名称', '材料类型'], []),
            ('e_ver', '材料版本', ['版本号', '文件名', 'SHA-256'], ['弱实体']),
        ],
        rels=[
            ('r_owner', '负责', ('e_person', '1'), ('e_paper', 'N'), []),
            ('r_sign', '署名', ('e_person', 'M'), ('e_paper', 'N'), ['作者顺序', '是否通讯']),
            ('r_maint', '授权维护', ('e_person', 'M'), ('e_paper', 'N'), ['授权范围']),
            ('r_contain', '包含', ('e_paper', '1'), ('e_mat', 'N'), []),
            ('r_hasver', '拥有版本', ('e_mat', '1'), ('e_ver', 'N'), []),
        ],
    ),
    dict(
        name='er-concept-3-batch', title='图 2-2  主题三：汇交批次与作者确认'
                                .replace('图 2-2', '图 2-3'),
        entities=[
            ('e_paper', '论文', ['论文ID'], []),
            ('e_batch', '汇交批次', ['批次序号', '批次状态'], []),
            ('e_snap', '论文信息快照', ['标题快照', '公开级别快照'], ['弱实体']),
            ('e_ba', '作者名单', ['作者顺序', '作者类型'], ['弱实体']),
            ('e_conf', '确认记录', ['确认状态', '操作时间', '意见/理由'], ['弱实体']),
            ('e_sub', '送审单', ['提交时间', '审核结论'], ['弱实体']),
        ],
        rels=[
            ('r_open', '发起', ('e_paper', '1'), ('e_batch', 'N'), []),
            ('r_freeze', '冻结', ('e_batch', '1'), ('e_snap', '1'), []),
            ('r_list', '列入', ('e_batch', '1'), ('e_ba', 'N'), []),
            ('r_confirm', '确认', ('e_ba', '1'), ('e_conf', '1'), ['（每批次每作者仅一条当前有效记录）']),
            ('r_submit', '送审', ('e_batch', '1'), ('e_sub', '1'), []),
        ],
    ),
    dict(
        name='er-concept-4-exp', title='图 2-4  主题四：实验追溯与共享授权',
        entities=[
            ('e_exp', '实验任务', ['实验名称', '评价指标'], []),
            ('e_run', '实验运行', ['运行参数', '软件环境', '运行状态'], []),
            ('e_res', '实验结果', ['图表编号', '结论'], ['弱实体']),
            ('e_ver', '材料版本', ['版本号', '类型'], []),
            ('e_req', '访问申请', ['申请理由', '申请状态'], []),
            ('e_grant', '访问授权', ['生效时间', '失效时间'], ['弱实体']),
        ],
        rels=[
            ('r_task', '设计', ('e_exp', '1'), ('e_run', 'N'), []),
            ('r_out', '产出', ('e_run', '1'), ('e_res', 'N'), []),
            ('r_use', '引用代码/数据/日志', ('e_run', 'N'), ('e_ver', '1'), ['版本类型必须匹配']),
            ('r_resver', '结果文件', ('e_res', 'N'), ('e_ver', '1'), []),
            ('r_apply', '申请', ('e_ver', '1'), ('e_req', 'N'), []),
            ('r_grant', '审批通过生成', ('e_req', '1'), ('e_grant', '1'), []),
            ('r_scope', '授权范围', ('e_grant', 'N'), ('e_ver', '1'), []),
        ],
    ),
]


def chen(fig):
    L = []
    L.append('  graph [rankdir=LR, splines=true, overlap=false, nodesep=0.30, ranksep=0.55,'
             ' fontname="%s", bgcolor="white", pad=0.2];' % FONT)
    L.append('  node [fontname="%s", fontsize=11];' % FONT)
    L.append('  edge [fontname="%s", fontsize=9, color="%s", penwidth=1.0];' % (FONT, C_EDGE))
    for eid, label, attrs, marks in fig['entities']:
        weak = '弱实体' in marks
        L.append('  %s [label=<<B>%s</B>>, shape=box, style="filled%s", fillcolor="%s", color="%s",'
                 ' penwidth=1.6, width=1.5, height=0.55%s];'
                 % (eid, label, ',rounded' if weak else '', C_ENT, C_ENT_BORDER,
                    ', peripheries=2' if weak else ''))
        for i, a in enumerate(attrs):
            aid = f'a_{eid}_{i}'
            lab = f'<U>{a}</U>' if i == 0 else a
            L.append('  %s [label=<%s>, shape=ellipse, style="filled", fillcolor="%s", color="%s",'
                     ' fontsize=10];' % (aid, lab, C_ATTR, C_ATTR_BORDER))
            L.append('  %s -- %s [color="%s", penwidth=0.8, constraint=false];' % (eid, aid, C_ATTR_BORDER))
    for rid, label, (e1, c1), (e2, c2), attrs in fig['rels']:
        L.append('  %s [label=<<B>%s</B>>, shape=diamond, style="filled", fillcolor="%s", color="%s",'
                 ' penwidth=1.2, width=1.35, height=0.75, fontsize=10];' % (rid, label, C_REL, C_REL_BORDER))
        L.append('  %s -- %s [label="%s", penwidth=1.2];' % (e1, rid, c1))
        L.append('  %s -- %s [label="%s", penwidth=1.2];' % (rid, e2, c2))
        for i, a in enumerate(attrs):
            aid = f'a_{rid}_{i}'
            L.append('  %s [label=<%s>, shape=ellipse, style="filled,dashed", fillcolor="%s",'
                     ' color="%s", fontsize=9];' % (aid, a, C_ATTR, C_REL_BORDER))
            L.append('  %s -- %s [style=dashed, color="%s", penwidth=0.8, constraint=false];'
                     % (rid, aid, C_REL_BORDER))
    return '\n'.join(L)


# ---------------------------------------------------------------- 总体关系图（crow's foot）
GRP_TITLE = {
    'A': '组织与权限', 'B': '论文与科研材料', 'C': '汇交批次与作者确认',
    'D': '送审与审核', 'E': '实验追溯', 'F': '共享授权与审计',
}
KEY_ORDER = ['PK', 'FK']


def key_sets(t):
    """返回 {(列名集合): 是否唯一} 用于判断 1:1 / 1:N"""
    uq = [tuple(u) for u in t.get('uq', [])]
    pk = tuple(c['n'] for c in t['cols'] if c['pk'])
    return uq, pk


def relational():
    L = []
    L.append('  graph [rankdir=LR, splines=spline, overlap=false, nodesep=0.42, ranksep=1.15,'
             ' fontname="%s", bgcolor="white", pad=0.25];' % FONT)
    L.append('  node [shape=plaintext, fontname="%s", fontsize=9];' % FONT)
    L.append('  edge [color="#94a3b8", penwidth=1.1, arrowsize=0.9];')
    for grp, title in GRP_TITLE.items():
        tabs = [t for t in M.TABLES if t['grp'] == grp]
        if not tabs:
            continue
        L.append(f'  subgraph cluster_{grp} {{')
        L.append(f'    label=<<B>{title}</B>>; fontsize=13; fontcolor="#1e3a8a"; style="rounded,filled";'
                 f' fillcolor="#f1f5f9"; color="#cbd5e1"; margin=12;')
        for t in tabs:
            fkcols = {f['col']: f['ref_table'] for f in t.get('fk', [])}
            rows = []
            for c in t['cols']:
                if c['pk'] or c['n'] in fkcols:
                    tag = 'PK' if c['pk'] else 'FK'
                    col = '#1d4ed8' if tag == 'PK' else '#0f766e'
                    rows.append(
                        f'<TR><TD ALIGN="LEFT" BGCOLOR="#ffffff"><FONT COLOR="{col}" POINT-SIZE="8"><B>{tag}</B></FONT></TD>'
                        f'<TD ALIGN="LEFT"><B>{c["n"]}</B></TD></TR>')
                elif len(rows) < 7:
                    rows.append(f'<TR><TD ALIGN="LEFT" BGCOLOR="#ffffff"></TD>'
                                f'<TD ALIGN="LEFT"><FONT COLOR="#64748b">{c["n"]}</FONT></TD></TR>')
            L.append(f'''    t_{t['name']} [label=<<TABLE BORDER="0" CELLBORDER="1" CELLSPACING="0" CELLPADDING="3">
      <TR><TD COLSPAN="2" BGCOLOR="#1e40af"><FONT COLOR="white"><B>{t['cn']}</B> <FONT POINT-SIZE="8">{t['name']}</FONT></FONT></TD></TR>
      {''.join(rows)}
    </TABLE>>];''')
        L.append('  }')
    return '\n'.join(L)


def rel_edges():
    L = []
    for t in M.TABLES:
        uq, pk = key_sets(t)
        for f in t.get('fk', []):
            col = f['col']
            one_to_one = (col,) in uq or (col,) == pk
            nullable = not any(c['n'] == col and (c['nn'] or c['pk']) for c in t['cols'])
            tail = 'teetee' if nullable else 'tee'
            head = 'teetee' if one_to_one else 'crow'
            L.append(f'  t_{f["ref_table"]} -> t_{t["name"]} [dir=both, arrowtail={tail}, arrowhead={head},'
                     f' tooltip="{col}"];')
    return '\n'.join(L)


# ---------------------------------------------------------------- 批次状态机
STATES = [
    ('DRAFT', '草稿\nDRAFT', '#e2e8f0', '#475569'),
    ('PENDING_AUTHORS', '待共同作者确认\nPENDING_AUTHORS', '#fef3c7', '#b45309'),
    ('AUTHORS_CONFIRMED', '确认完成待提交\nAUTHORS_CONFIRMED', '#dbeafe', '#1d4ed8'),
    ('PENDING_REVIEW', '待管理员审核\nPENDING_REVIEW', '#e0e7ff', '#4338ca'),
    ('IN_REVIEW', '审核中\nIN_REVIEW', '#ede9fe', '#6d28d9'),
    ('ARCHIVED', '已归档\nARCHIVED', '#dcfce7', '#15803d'),
    ('OBJECTION', '存在异议\nOBJECTION', '#fee2e2', '#b91c1c'),
    ('REJECTED', '退回修改\nREJECTED', '#ffedd5', '#c2410c'),
    ('WITHDRAWN', '已撤回\nWITHDRAWN', '#f1f5f9', '#64748b'),
]
TRANS = [
    ('DRAFT', 'PENDING_AUTHORS', '发起确认\n（冻结快照）'),
    ('PENDING_AUTHORS', 'AUTHORS_CONFIRMED', '全部作者已确认'),
    ('AUTHORS_CONFIRMED', 'PENDING_AUTHORS', '作者撤回确认'),
    ('PENDING_AUTHORS', 'OBJECTION', '作者提出异议'),
    ('AUTHORS_CONFIRMED', 'OBJECTION', '作者提出异议'),
    ('OBJECTION', 'PENDING_AUTHORS', '异议处理完毕'),
    ('AUTHORS_CONFIRMED', 'PENDING_REVIEW', '负责人提交审核'),
    ('PENDING_REVIEW', 'IN_REVIEW', '管理员受理'),
    ('PENDING_REVIEW', 'WITHDRAWN', '负责人整体撤回'),
    ('IN_REVIEW', 'ARCHIVED', '审核通过'),
    ('IN_REVIEW', 'REJECTED', '审核退回'),
    ('REJECTED', 'WITHDRAWN', '不再修改'),
]


def state_machine():
    L = []
    L.append('  graph [rankdir=LR, splines=true, nodesep=0.45, ranksep=0.85, fontname="%s", bgcolor="white"];' % FONT)
    L.append('  node [shape=box, style="rounded,filled", fontname="%s", fontsize=10, penwidth=1.4,'
             ' width=1.55, height=0.72];' % FONT)
    L.append('  edge [fontname="%s", fontsize=8.5, color="#475569", penwidth=1.1];' % FONT)
    for sid, label, fill, border in STATES:
        L.append(f'  {sid} [label="{label}", fillcolor="{fill}", color="{border}"];')
    for a, b, lab in TRANS:
        L.append(f'  {a} -> {b} [label="{lab}", color="#475569"];')
    return '\n'.join(L)


# ---------------------------------------------------------------- 系统架构图
def arch():
    boxes = [
        ('browser', '浏览器（原型 / 前端）', '登录与待办 · 论文与材料 · 作者确认 · 审核看板 · 实验追溯 · 共享申请', '#dbeafe', '#1d4ed8'),
        ('api', '接口层 REST API', '身份认证与权限校验（角色 ∧ 关系 ∧ 前置状态）· 参数校验 · 统一错误码', '#e0e7ff', '#4338ca'),
        ('svc', '业务服务层', '批次服务 · 确认服务 · 送审审核服务 · 材料版本服务 · 实验追溯服务 · 授权服务', '#ede9fe', '#6d28d9'),
        ('dao', '数据访问层', '事务边界 · 行级锁（SELECT … FOR UPDATE）· 存储过程调用 · 只增不改的写入约束', '#fae8ff', '#a21caf'),
        ('db', 'MySQL 8.0', '24 张表 · 2 个视图 · 外键/唯一/CHECK 约束 · 存储过程 · 触发器 · 索引', '#dcfce7', '#15803d'),
        ('fs', '文件存储（本地文件系统）', '按 storage_key 存放原始文件 · SHA-256 校验 · 下载前现场鉴权', '#fef3c7', '#b45309'),
    ]
    L = ['  graph [rankdir=TB, nodesep=0.35, ranksep=0.42, fontname="%s", bgcolor="white"];' % FONT,
         '  node [shape=box, style="rounded,filled", fontname="%s", fontsize=10, penwidth=1.3, width=6.2];' % FONT,
         '  edge [color="#475569", penwidth=1.2, arrowsize=0.8];']
    for bid, title, desc, fill, border in boxes:
        L.append(f'  {bid} [label=<<B>{title}</B><BR/><FONT POINT-SIZE="9">{desc}</FONT>>,'
                 f' fillcolor="{fill}", color="{border}"];')
    for a, b in [('browser', 'api'), ('api', 'svc'), ('svc', 'dao'), ('dao', 'db'), ('dao', 'fs')]:
        L.append(f'  {a} -> {b};')
    return '\n'.join(L)


def main():
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    os.makedirs(ER, exist_ok=True)
    # 概念 E-R 图由 gen_er_chen.py 统一渲染（固定坐标、版面可控）；
    # all 模式不再生成概念图，只生成总体关系图/状态机/架构图，避免两套布局互相覆盖。
    if which == 'chen':
        for fig in FIGURES:
            p = dot_file(fig['name'], chen(fig), extra='-Gsize=13,9!')
            print('chen  ->', p)
    if which in ('rel', 'all'):
        body = relational() + '\n' + rel_edges()
        # 关系图单独放 figures/ 根目录：逻辑结构设计总图
        src = f'digraph er_relational {{\n{body}\n}}\n'
        io.open('build/er_relational.dot', 'w', encoding='utf-8').write(src)
        out = os.path.join(OUT, 'er-relational.png')
        subprocess.run([DOT, '-Tpng', '-Gdpi=150', '-Gsize=20,16!', '-o', out,
                        'build/er_relational.dot'], check=True)
        print('rel   ->', out)
    if which in ('state', 'all'):
        io.open('build/state_batch.dot', 'w', encoding='utf-8').write(
            f'digraph st {{\n{state_machine()}\n}}\n')
        out = os.path.join(OUT, 'state-batch.png')
        subprocess.run([DOT, '-Tpng', '-Gdpi=170', '-Gsize=13,7!', '-o', out, 'build/state_batch.dot'], check=True)
        print('state ->', out)
    if which in ('arch', 'all'):
        io.open('build/arch.dot', 'w', encoding='utf-8').write(f'digraph ar {{\n{arch()}\n}}\n')
        out = os.path.join(OUT, 'arch-system.png')
        subprocess.run([DOT, '-Tpng', '-Gdpi=170', '-o', out, 'build/arch.dot'], check=True)
        print('arch  ->', out)


if __name__ == '__main__':
    main()
