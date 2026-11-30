# -*- coding: utf-8 -*-
"""生成阶段性汇报 PPT：docs/05-阶段性汇报.pptx（16:9，13 页）。"""
import os
import sys

sys.path.insert(0, os.path.join(os.environ.get('TEMP', ''), 'pptxlib'))
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.oxml.ns import qn
from pptx.util import Cm, Emu, Inches, Pt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIG = os.path.join(ROOT, 'figures')
ERE = os.path.join(ROOT, 'figures', 'er')
SHOT = os.path.join(ROOT, 'build', 'shots')
OUT = os.path.join(ROOT, 'docs', '05-阶段性汇报.pptx')

NAVY = RGBColor(0x1F, 0x3A, 0x5F)
BLUE = RGBColor(0x2E, 0x5C, 0x8A)
ACCENT = RGBColor(0xC2, 0x41, 0x0C)
GRAY = RGBColor(0x59, 0x59, 0x59)
LIGHT = RGBColor(0xF4, 0xF7, 0xFA)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
FONT = '微软雅黑'

W, H = Inches(13.333), Inches(7.5)
prs = Presentation()
prs.slide_width, prs.slide_height = W, H
BLANK = prs.slide_layouts[6]


def tb(slide, left, top, width, height, text, size=18, bold=False, color=GRAY,
       align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, line=1.25, font=FONT):
    box = slide.shapes.add_textbox(left, top, width, height)
    tf = box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = Cm(0.1)
    tf.margin_top = tf.margin_bottom = 0
    lines = text.split('\n')
    for i, ln in enumerate(lines):
        par = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        par.alignment = align
        par.line_spacing = line
        run = par.add_run()
        run.text = ln
        run.font.size = Pt(size)
        run.font.bold = bold
        run.font.color.rgb = color
        run.font.name = font
        rpr = run._r.get_or_add_rPr()
        rf = rpr.find(qn('a:latin'))
        ea = rpr.find(qn('a:ea'))
        if ea is None:
            ea = rpr.makeelement(qn('a:ea'), {})
            rpr.append(ea)
        ea.set('typeface', font)
    return box


def rect(slide, left, top, width, height, fill=LIGHT, line=None, shape=MSO_SHAPE.RECTANGLE):
    s = slide.shapes.add_shape(shape, left, top, width, height)
    if fill is None:
        s.fill.background()
    else:
        s.fill.solid()
        s.fill.fore_color.rgb = fill
    if line is None:
        s.line.fill.background()
    else:
        s.line.color.rgb = line
        s.line.width = Pt(1)
    s.shadow.inherit = False
    return s


def page(title, kicker=None, n=None):
    s = prs.slides.add_slide(BLANK)
    rect(s, 0, 0, W, Inches(1.06), fill=WHITE)
    rect(s, 0, Inches(1.06), W, Emu(28575), fill=NAVY)
    tb(s, Inches(0.86), Inches(0.30), Inches(10.6), Inches(0.6), title, 28, True, NAVY)
    if kicker:
        tb(s, Inches(0.9), Inches(1.26), Inches(11.6), Inches(0.4), kicker, 12.5, False, ACCENT)
    if n is not None:
        tb(s, Inches(12.1), Inches(6.86), Inches(0.9), Inches(0.35), str(n), 11, False,
           RGBColor(0x9A, 0xA5, 0xB1), PP_ALIGN.RIGHT)
    return s


def bullet_list(slide, items, left=Inches(0.95), top=Inches(1.75), width=Inches(11.4),
                size=16, gap=10, dot=NAVY):
    """一个文本框内多段落自动折行，避免手工推算行高导致的项目符号错位。

    items: [(粗体前缀, 说明), ...] 或纯字符串。
    """
    box = slide.shapes.add_textbox(left, top, width, Inches(4.9))
    tf = box.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = Cm(0.1)
    tf.margin_top = tf.margin_bottom = 0
    for i, it in enumerate(items):
        head, body = (it, '') if isinstance(it, str) else it
        par = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        par.line_spacing = 1.35
        par.space_after = Pt(gap)
        pPr = par._p.get_or_add_pPr()
        pPr.set('marL', '285750')
        pPr.set('indent', '-285750')
        bf = pPr.makeelement(qn('a:buFont'), {'typeface': 'Arial'})
        bc = pPr.makeelement(qn('a:buChar'), {'char': '•'})
        pPr.append(bf)
        pPr.append(bc)
        r1 = par.add_run()
        r1.text = head
        r1.font.size = Pt(size)
        r1.font.bold = True
        r1.font.color.rgb = NAVY
        r1.font.name = FONT
        if body:
            r2 = par.add_run()
            r2.text = '　' + body
            r2.font.size = Pt(size)
            r2.font.color.rgb = GRAY
            r2.font.name = FONT
    return box


def table(slide, header, rows, left, top, width, heights=None, size=12, header_size=12,
          widths=None):
    shape = slide.shapes.add_table(len(rows) + 1, len(header), left, top, width,
                                   Inches(0.42) * (len(rows) + 1))
    t = shape.table
    if widths:
        for i, w in enumerate(widths):
            t.columns[i].width = Inches(w)
    t.first_row = True
    t.horz_banding = True
    for i, txt in enumerate(header):
        cell = t.cell(0, i)
        cell.text = ''
        cell.fill.solid()
        cell.fill.fore_color.rgb = NAVY
        cell.margin_left = cell.margin_right = Cm(0.15)
        par = cell.text_frame.paragraphs[0]
        par.alignment = PP_ALIGN.CENTER
        r = par.add_run()
        r.text = str(txt)
        r.font.size = Pt(header_size)
        r.font.bold = True
        r.font.color.rgb = WHITE
        r.font.name = FONT
    for ri, row in enumerate(rows, start=1):
        for ci, txt in enumerate(row):
            cell = t.cell(ri, ci)
            cell.text = ''
            cell.fill.solid()
            cell.fill.fore_color.rgb = WHITE if ri % 2 else RGBColor(0xF7, 0xF9, 0xFB)
            cell.margin_left = cell.margin_right = Cm(0.15)
            cell.margin_top = cell.margin_bottom = Cm(0.05)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            par = cell.text_frame.paragraphs[0]
            par.line_spacing = 1.0
            r = par.add_run()
            r.text = str(txt)
            r.font.size = Pt(size)
            r.font.color.rgb = GRAY
            r.font.name = FONT
    return t


def pic(slide, path, left, top, width=None, height=None, caption=None):
    if width is not None and height is None:
        p = slide.shapes.add_picture(path, left, top, width=width)
    elif height is not None and width is None:
        p = slide.shapes.add_picture(path, left, top, height=height)
    else:
        p = slide.shapes.add_picture(path, left, top, width=width, height=height)
    if caption:
        tb(slide, left, top + p.height + Inches(0.06), p.width, Inches(0.3), caption, 10.5,
           False, RGBColor(0x8A, 0x93, 0x9E), PP_ALIGN.CENTER)
    return p


# ============================================================ 1 封面
s = prs.slides.add_slide(BLANK)
rect(s, 0, 0, W, H, fill=NAVY)
rect(s, 0, Inches(4.62), W, Emu(9525 * 3), fill=RGBColor(0x4A, 0x74, 0xA8))
tb(s, Inches(1.0), Inches(1.55), Inches(11.3), Inches(0.5),
   '数据库系统概论 · 课程大作业 · 阶段性交流', 15, False, RGBColor(0xA8, 0xC0, 0xDC))
tb(s, Inches(1.0), Inches(2.20), Inches(11.3), Inches(1.5),
   '科研论文原始数据汇交管理平台', 40, True, WHITE)
tb(s, Inches(1.0), Inches(3.30), Inches(11.3), Inches(0.9),
   '从“文件堆在硬盘里”到“每份数据可被追溯、可被授权、可被重现”', 18, False,
   RGBColor(0xC9, 0xD8, 0xE8))
tb(s, Inches(1.0), Inches(4.95), Inches(6.0), Inches(1.6),
   '汇报人：第 3 组\n课程：数据库系统概论\n学院：信息与计算技术研究所', 13,
   False, RGBColor(0xA8, 0xC0, 0xDC), line=1.7)
tb(s, Inches(8.4), Inches(4.95), Inches(4.0), Inches(1.6),
   '2026 年 12 月 1 日\n阶段目标：任务书 · E-R 图 · 逻辑结构 · 界面原型', 13,
   False, RGBColor(0xA8, 0xC0, 0xDC), PP_ALIGN.RIGHT, line=1.7)

# ============================================================ 2 背景
s = page('一、要解决的问题', '研究所每年几十篇论文，材料散落在个人电脑、邮件附件与临时网盘里', 2)
bullet_list(s, [
    ('谁算作者、顺序是什么，事后说不清', '论文被引用、被质疑时，无法证明当时的署名与贡献'),
    ('交上去的是哪个版本，无从考证', '代码改了三次、数据清洗了两轮，归档的到底是哪一份'),
    ('实验结果复现不了', '只留了结果图，没留代码版本、数据版本与运行参数'),
    ('材料能不能给外人，全凭口头', '没有授权记录，也没有“谁在什么时候下载了什么”的留痕'),
], top=Inches(1.85), size=15.5)

rect(s, Inches(0.95), Inches(4.55), Inches(11.4), Inches(1.15), fill=LIGHT)
tb(s, Inches(1.2), Inches(4.72), Inches(11.0), Inches(0.9),
   '一句话概括：缺的不是存储空间，而是“汇交这一刻”的可信记录 —— 谁确认、确认了什么、什么时候、能不能给谁看。',
   14.5, True, NAVY)

# ============================================================ 3 目标与范围
s = page('二、四个目标与它们在库里的落点', '把“汇交全过程”做成一条可追溯的闭环：谁确认、交了什么、谁审的、能给谁看', 3)
tb(s, Inches(0.95), Inches(1.72), Inches(5.4), Inches(0.4), '四个目标', 17, True, NAVY)
bullet_list(s, [
    ('G1 逐人确认', '每位作者以本人身份确认署名与材料版本，不能代确认'),
    ('G2 版本留痕', '文件只增不改，每次更新生成新版本，旧版本永久可查'),
    ('G3 状态可审', '九个状态的批次流转，每一步都有责任人与时间'),
    ('G4 授权可撤', '访问精确到版本，到期或撤销即失效'),
], top=Inches(2.12), width=Inches(5.3), size=13.5)

tb(s, Inches(7.0), Inches(1.72), Inches(5.0), Inches(0.4), '每个目标在库里的落点', 17, True, ACCENT)
bullet_list(s, [
    ('G1', 'author_confirmation 用复合外键 (batch_id, person_id) 绑到本批次名单'),
    ('G2', 'material_version 只追加，版本号在材料内唯一'),
    ('G3', 'batch.status 九态 CHECK + 审核结论落在 submission'),
    ('G4', 'access_grant 绑定具体 version_id，可撤销、可到期'),
], left=Inches(7.0), top=Inches(2.12), width=Inches(5.0), size=12.5, dot=ACCENT)

rect(s, Inches(0.95), Inches(5.55), Inches(11.4), Inches(1.0), fill=LIGHT)
tb(s, Inches(1.2), Inches(5.72), Inches(11.0), Inches(0.7),
   '技术约束：关系数据库须支持视图 / 存储过程 / 触发器 / 事务；文件可放本地文件系统，库内只存元数据与存储标识 + SHA-256。',
   13, False, GRAY)

# ============================================================ 4 角色与权限
s = page('三、五类角色与三条铁律', '权限不是一个字段，而是“角色 ∧ 关系 ∧ 前置状态”的三重判断', 4)
table(s, ['角色', '能做什么', '明确不能做什么'], [
    ['研究所管理员', '受理批次、给出审核结论、审批访问申请', '不能替作者确认，不能修改论文内容'],
    ['论文负责人', '发起批次、组织材料、提交送审、整体撤回', '不能在他人未确认时强行提交'],
    ['共同作者', '以本人身份确认 / 撤回确认 / 提出异议', '不能确认他人的部分，不能审核'],
    ['授权维护成员', '整理材料、补充版本、维护实验信息', '不能代作者确认，不能代管理员审核'],
    ['数据使用者', '查看公开材料、申请受限材料', '任何未授权下载都会被拒绝并留痕'],
], Inches(0.9), Inches(1.72), Inches(11.5), size=12.5,
        widths=[1.9, 5.1, 4.5])

y = Inches(5.05)
rect(s, Inches(0.9), y, Inches(11.5), Inches(1.5), fill=LIGHT)
tb(s, Inches(1.15), y + Inches(0.14), Inches(11.0), Inches(1.2),
   '三条铁律\n'
   '① 作者身份不含管理权 —— 管理员若不在作者名单内，也不能替任何作者确认；负责人若在名单内，同样必须本人确认；\n'
   '② 访问授权不产生身份 —— 获批下载某版本，不因此变成作者或维护成员；\n'
   '③ 运维权限不替代业务审核 —— 能操作数据库，不等于能批准一次汇交。',
   12.5, False, GRAY, line=1.5)

# ============================================================ 5 核心概念
s = page('四、核心概念：汇交批次', '一篇论文同一时间只允许一个未结束批次；批次一旦发起即冻结内容', 5)
table(s, ['冻结什么', '存在哪里', '为什么必须冻结'], [
    ['论文信息（标题/摘要/公开级别）', 'batch_paper_snapshot', '作者确认的是“这一版论文”，不是随时会变的当前值'],
    ['作者名单与顺序', 'batch_author', '署名顺序是学术贡献的直接体现，事后改动必须重新确认'],
    ['材料版本清单', 'batch_material', '确认的是确定的版本号，而不是“最新版”'],
    ['实验与运行环境', 'batch_experiment', '半年后回看，要能重现当时的参数、CUDA 与硬件'],
], Inches(0.9), Inches(1.78), Inches(11.5), size=12.5, widths=[4.4, 3.2, 3.9])

rect(s, Inches(0.9), Inches(4.42), Inches(5.55), Inches(1.55), fill=LIGHT)
tb(s, Inches(1.1), Inches(4.58), Inches(5.2), Inches(1.25),
   '为什么要“批次”而不是“状态字段”？\n'
   '状态字段只能记“现在”，批次能记“每一轮各自确认过什么”。退回修改后新建第二轮，第一轮的确认与材料仍完整保留。',
   11.5, False, GRAY, line=1.45)
rect(s, Inches(6.85), Inches(4.42), Inches(5.55), Inches(1.55), fill=LIGHT)
tb(s, Inches(7.05), Inches(4.58), Inches(5.2), Inches(1.25),
   '“一论文仅一个未结束批次”怎么保证？\n'
   '生成列 active_paper_id（仅未结束状态有值）+ 唯一索引：数据库层直接拒绝第二个未结束批次，不依赖代码自觉。',
   11.5, False, GRAY, line=1.45)

# ============================================================ 6 状态机
s = page('五、批次状态机：9 个状态', '状态不是标签，而是“谁在什么条件下能做什么”的开关', 6)
pic(s, os.path.join(FIG, 'state-batch.png'), Inches(0.72), Inches(1.72), width=Inches(11.9))
bullet_list(s, [
    ('撤回确认即回退', '即使曾全员确认，批次也退回“待共同作者确认”'),
    ('撤回是一个整体动作', '负责人只能撤回前三个状态；进入审核后只能由管理员退回'),
    ('两个终态', '已归档、已撤回不可再改，任何修改都要新建批次'),
], left=Inches(0.85), top=Inches(4.42), width=Inches(6.35), size=12.5, gap=8)
rect(s, Inches(7.45), Inches(4.35), Inches(5.15), Inches(2.2), fill=LIGHT)
tb(s, Inches(7.65), Inches(4.50), Inches(4.8), Inches(1.95),
   '为什么终态必须“真终态”\n'
   '归档后若还能改材料版本，所谓“回查第一批次仍显示当时的环境说明”就不成立。\n'
   '因此归档时把批次置为 ARCHIVED，其快照表只读；需要改进的部分另起第二批次，'
   '第一轮记录原样保留。', 11.5, False, GRAY, line=1.45)

# ============================================================ 7 E-R
s = page('六、E-R 图：24 个实体、22 条联系', '按三个主题切分：组织与权限 / 论文与材料 / 汇交与确认', 7)
pic(s, os.path.join(ERE, 'er-concept-3-batch.png'), Inches(0.55), Inches(1.62),
    height=Inches(4.85), caption='局部概念图（汇交与确认），完整四张见 docs/02')
bullet_list(s, [
    ('组织与权限', '人员与账号 1:1 分离；角色 M:N，用“授予时间/撤销时间”保留有效期'),
    ('论文与材料', '作者 M:N 带顺序；一篇论文 1:N 材料，一份材料 1:N 版本'),
    ('汇交与确认', '批次冻结论文信息、作者名单与材料清单（弱实体双线框）'),
    ('实验与共享', '运行引用代码/数据/日志三类版本；访问授权精确绑定到版本'),
], left=Inches(8.05), top=Inches(1.95), width=Inches(4.85), size=13.5, gap=12)

# ============================================================ 8 关系总图
s = page('六、E-R 图：总体关系（24 张表）', '每个实体一张表；1:N 用外键，M:N 用中间表，弱实体带快照', 8)
pic(s, os.path.join(FIG, 'er-relational.png'), Inches(0.30), Inches(1.58),
    height=Inches(5.58))
table(s, ['分组', '表数', '包括的表'], [
    ['A 组织与权限', '5', 'institute、person、account、role、person_role'],
    ['B 论文与材料', '5', 'paper、paper_author、paper_maintainer、material、material_version'],
    ['C 汇交与确认', '7', 'submission_batch、batch_paper_snapshot、batch_author、batch_material、batch_experiment、author_confirmation、confirmation_history'],
    ['D 送审与审核', '1', 'submission（送审与审核结论合一）'],
    ['E 实验追溯', '3', 'experiment、experiment_run、experiment_result'],
    ['F 共享与审计', '3', 'access_request、access_grant、operation_log'],
], Inches(4.55), Inches(1.68), Inches(8.35), size=10.5, widths=[1.85, 0.75, 5.75])
tb(s, Inches(4.55), Inches(5.95), Inches(8.3), Inches(1.0),
   '读法：蓝色小格为字段，PK/FK 标注主键与外键；左侧灰色分组框对应上表六个主题。\n'
   '完整可读版见 docs/02 第 5 节（横向整页）与 figures/er-relational.png。',
   10.5, False, RGBColor(0x8A, 0x93, 0x9E), line=1.4)

# ============================================================ 9 逻辑结构
s = page('七、逻辑结构：24 表 / 205 字段 / 53 外键 / 28 检查', '已用 MySQL 8.0.45 实测建库通过', 9)
table(s, ['分组', '表数', '代表性表', '设计要点'], [
    ['A 组织与权限', '5', 'institute / person / account / role / person_role', '人员与账号分离；角色有效期用生成列保证唯一有效'],
    ['B 论文与材料', '5', 'paper / paper_author / material / material_version', '作者不重复且顺序不重复；版本号表内唯一'],
    ['C 汇交与确认', '7', 'submission_batch / batch_* / author_confirmation', '快照四表 + 确认与历史分离（当前态 / 追加态）'],
    ['D 送审与审核', '1', 'submission', '送审与结论合表，一批次唯一，重复提交库层被拒'],
    ['E 实验追溯', '3', 'experiment / experiment_run / experiment_result', '运行引用代码、数据、日志三类版本，类型校验'],
    ['F 共享与审计', '3', 'access_request / access_grant / operation_log', '申请与授权分离；授权绑定版本；日志只追加'],
], Inches(0.9), Inches(1.72), Inches(11.5), size=11,
        widths=[1.75, 0.9, 4.45, 4.4])
tb(s, Inches(0.9), Inches(5.35), Inches(11.5), Inches(1.2),
   '规范化：全部表达到 3NF；仅保留三处受控冗余（材料类型冗余到版本行、审核结论冗余到批次视图、确认计数由视图计算），'
   '每处都写明了维护方式（见 docs/03 表 1-2）。', 12.5, False, GRAY, line=1.5)

# ============================================================ 10 三个约束
s = page('八、库层不靠代码自觉：20 个 P0 触发器 + 最小权限', '三个代表例子 + 20 个 P0 触发器 + 24 表最小权限，均已在 MySQL 8.0.45 实测', 10)
items = [
    ('① 确认必须来自本批次名单',
     'author_confirmation 用复合外键 (batch_id, person_id) → batch_author，人员存在但不在名单内 → 1452'),
    ('② 一论文只能有一个未结束批次',
     '生成列 active_paper_id + UNIQUE，插入第二个未结束批次 → 1062 Duplicate entry'),
    ('③ 重复提交与非法状态',
     'submission 上 uk(batch_id) → 1062；状态列 CHECK → 3819 Check constraint is violated'),
]
y = Inches(1.80)
for head, body in items:
    rect(s, Inches(0.9), y, Inches(11.5), Inches(1.28), fill=LIGHT)
    tb(s, Inches(1.15), y + Inches(0.12), Inches(11.0), Inches(0.4), head, 15, True, NAVY)
    tb(s, Inches(1.15), y + Inches(0.58), Inches(11.0), Inches(0.6), body, 12, False, GRAY)
    y += Inches(1.45)
tb(s, Inches(0.9), Inches(6.35), Inches(11.5), Inches(0.5),
   '以上三条均已在临时实例（MySQL 8.0.45）中实际执行并留下报错文本，写入 docs/03 表 5-2 与测试材料。',
   11.5, False, ACCENT)

# ============================================================ 11 界面
s = page('九、界面原型：把约束做进页面', '单文件可点原型，12 个界面（含登录）/ 11 个业务页 + 5 个身份', 11)
pic(s, os.path.join(SHOT, 'batch.png'), Inches(0.42), Inches(1.66), width=Inches(6.1),
    caption='批次详情：快照信息 + 确认进度 + 冻结材料清单')
pic(s, os.path.join(SHOT, 'confirm.png'), Inches(7.05), Inches(1.66), width=Inches(5.75),
    caption='作者确认页：只读快照，外部作者第 4 位')
tb(s, Inches(0.42), Inches(6.02), Inches(6.3), Inches(0.9),
   '置灰的“提交送审”不是 bug：3/4 已确认时按钮可见但不可用，并写明原因；\n绕过前端直接调用接口同样返回 E4001。',
   11.5, False, GRAY, line=1.4)

# ============================================================ 12 进度与下一步
s = page('十、进度、困难与下一步', '阶段检查要求的四项交付已全部完成，按依赖顺序推进后续实现', 12)
table(s, ['阶段', '交付物', '状态'], [
    ['S0 需求与建模', '任务书、E-R 图、逻辑结构、数据字典', '已完成'],
    ['S1 数据库脚本', '01-schema.sql（24 表 / 2 视图 / 53 FK）+ 20 个 P0 触发器 + 8 项约束实测', '已完成'],
    ['S2 界面原型', 'prototype 12 界面 / 11 业务页 + 设计说明', '已完成'],
    ['S3 服务与事务', 'API、存储过程、触发器、事务与并发控制', '待做'],
    ['S4 测试与文档', '六类测试材料、部署说明、答辩材料', '待做'],
], Inches(0.9), Inches(1.70), Inches(11.5), size=12, widths=[2.6, 7.0, 1.9])

rect(s, Inches(0.9), Inches(4.60), Inches(5.55), Inches(1.95), fill=LIGHT)
tb(s, Inches(1.1), Inches(4.72), Inches(5.2), Inches(1.7),
   '三个真实困难\n'
   '· 确认与批次的有效对应，只能靠复合外键，否则“人和批次都存在”就能插进去\n'
   '· “一论文一个未结束批次”无法用普通唯一键表达，最后用生成列 + UNIQUE 解决\n'
   '· 快照与当前值必须在界面上彻底分开，否则退回后作者看到的是新内容',
   11.5, False, GRAY, line=1.4)
rect(s, Inches(6.85), Inches(4.60), Inches(5.55), Inches(1.95), fill=WHITE,
     line=RGBColor(0xD5, 0xDE, 0xE8))
tb(s, Inches(7.05), Inches(4.72), Inches(5.2), Inches(1.7),
   '下一步（按依赖顺序，不设日历日期）\n'
   '· 提交审核存储过程 + 事务边界，覆盖“提交 vs 撤回确认”并发\n'
   '· 三类查询与两个视图接入真实数据\n'
   '· P1 快照冻结触发器与迁移演练\n'
   '· 可重复的并发测试脚本与执行计划对比',
   11.5, False, GRAY, line=1.4)

# ============================================================ 13 结束
s = prs.slides.add_slide(BLANK)
rect(s, 0, 0, W, H, fill=NAVY)
tb(s, Inches(1.0), Inches(2.55), Inches(11.3), Inches(0.9), '请老师和同学指正', 40, True, WHITE)
tb(s, Inches(1.0), Inches(3.75), Inches(11.3), Inches(1.4),
   '交付物：任务书 / E-R 图 / 逻辑结构与数据字典 / 界面说明与原型 / 汇报 PPT\n'
   '全部文件位于课程大作业目录，可按 README.md 的顺序复现。', 15, False,
   RGBColor(0xC9, 0xD8, 0xE8), line=1.7)

prs.save(OUT)
print('saved:', OUT, 'slides:', len(prs.slides.__iter__.__self__._sldIdLst))




