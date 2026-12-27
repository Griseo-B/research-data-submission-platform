# -*- coding: utf-8 -*-
"""生成 docs/03-逻辑结构设计.docx 与 docs/03-数据字典.xlsx（数据全部取自 build/spec_model.py）"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from docx.shared import Pt, RGBColor
from docx_util import (BLUE, GRAY, HEI, MONO, SONG, bullet, caption, code, h, image, new_doc, num,
                       p, set_font, table)
import spec_model as M

OUT_DOC = 'docs/03-逻辑结构设计.docx'
OUT_XLS = 'docs/03-数据字典.xlsx'
GRP_CN = {'A': 'A 组织与权限', 'B': 'B 论文与科研材料', 'C': 'C 汇交批次与作者确认',
          'D': 'D 送审与审核', 'E': 'E 实验运行与追溯', 'F': 'F 共享授权与审计'}
TABLES = M.TABLES
ST = M.stats()

# ---------------------------------------------------------------- 索引清单（从脚本解析，保证与库一致）
SCHEMA = open('sql/01-schema.sql', encoding='utf-8').read()
IDX = {}
for m in re.finditer(r'CREATE TABLE `(\w+)` \((.*?)\n\) ENGINE', SCHEMA, re.S):
    tname, body = m.group(1), m.group(2)
    for km in re.finditer(r'^\s+(UNIQUE )?KEY `(\w+)` \(([^)]+)\)', body, re.M):
        uniq = bool(km.group(1))
        cols = km.group(3).replace('`', '')
        IDX.setdefault(tname, []).append((km.group(2), cols, uniq))


def q(sql):
    return sql.strip()


VIEW_SQL = {v['name']: v['sql'] for v in M.VIEWS}

# ================================================================ DOCX
doc = new_doc('逻辑结构设计', '文档 03（V1.0）')


def schema_line(t):
    """把一张表写成关系模式记号：主键下划线、外键蓝色、非空 *。"""
    par = doc.add_paragraph()
    par.paragraph_format.space_before = Pt(2)
    par.paragraph_format.space_after = Pt(0)
    par.paragraph_format.left_indent = Pt(6)
    set_font(par.add_run(t['name']), MONO, 9.5, bold=True, color=BLUE)
    set_font(par.add_run('('), MONO, 9.5)
    for i, c in enumerate(t['cols']):
        if i:
            set_font(par.add_run(', '), MONO, 9.5)
        is_fk = any(f['col'] == c['n'] for f in t['fk']) or any(
            c['n'] in cf['cols'] for cf in M.COMPOSITE_FK if cf['table'] == t['name'])
        run = par.add_run(c['n'])
        set_font(run, MONO, 9.5, bold=bool(c['pk']), color=BLUE if is_fk else None)
        if c['pk']:
            run.font.underline = True
    set_font(par.add_run(')'), MONO, 9.5)
    # 约束说明行
    note = []
    pks = [c['n'] for c in t['cols'] if c['pk']]
    if pks:
        note.append('主键：' + ', '.join(pks))
    fk_parts = ['%s → %s(%s)' % (f['col'], f['ref_table'], f['ref_col']) for f in t['fk']]
    for cf in [x for x in M.COMPOSITE_FK if x['table'] == t['name']]:
        fk_parts.append('(%s) → %s(%s)' % (', '.join(cf['cols']), cf['ref_table'],
                                           ', '.join(cf['ref_cols'])))
    if fk_parts:
        note.append('外键：' + '；'.join(fk_parts))
    if t['uq']:
        note.append('唯一：' + '；'.join('(' + ', '.join(u) + ')' for u in t['uq']))
    ckn = len(t['ck'])
    if ckn:
        note.append('检查约束 %d 条' % ckn)
    if t.get('note'):
        note.append('说明：' + t['note'])
    par2 = doc.add_paragraph()
    par2.paragraph_format.left_indent = Pt(14)
    par2.paragraph_format.space_after = Pt(6)
    par2.paragraph_format.line_spacing = 1.15
    set_font(par2.add_run('　'.join(note)), SONG, 8.5, color=GRAY)


# ---------------------------------------------------------------- 1
h(doc, '1  设计原则与规范化', 1)
h(doc, '1.1  三条总体原则', 2)
bullet(doc, '**约束下沉**：能用数据库约束表达的规则，不在应用层重复实现。唯一键、复合外键、CHECK、'
            '生成列共承担了 12 条业务规则（见第 5 节）。')
bullet(doc, '**历史只增不改**：凡是“发生过的事”（确认、审核结论、材料版本、授权、审计）都用追加表'
            '或版本表记录，当前状态单独一列或一张表。')
bullet(doc, '**快照与实时分离**：批次冻结后，展示与审核读快照表；要改内容只能立新批次。')

h(doc, '1.2  规范化分析', 2)
p(doc, '全部 24 张表均满足第三范式（3NF），逐条论证如下：')
table(doc, ['范式', '要求', '本项目的满足情况'], [
    ['1NF', '每个属性不可再分', '所有列均为原子值。作者名单、材料清单等“多值”内容没有塞进'
                          '逗号分隔字符串，而是独立成表（paper_author、batch_material）'],
    ['2NF', '非主属性完全依赖于主键（针对复合主键）', '复合主键表共 2 张：batch_author、author_confirmation；'
                                        'paper_author、batch_material、batch_experiment、person_role 等通过唯一约束承载候选键。'
                                        '以批次作者名单为例，作者类型、单位、是否通讯等非主属性依赖 (batch_id, person_id) 整体，'
                                        '不存在只依赖 batch_id 的列——作者的姓名等信息留在 person 表，不在此冗余；'
                                        '作者顺序在批内唯一，由唯一键 (batch_id, author_order) 约束'],
    ['3NF', '非主属性之间不存在传递依赖', '典型例子：material_version 不存“材料名称”“论文标题”，'
                                '只存 material_id；batch_material 存材料类型与版本号，但这两列是**快照值**'
                                '（见 1.3），不是对 material/material_version 的实时传递依赖'],
], widths=[1.6, 5.0, 9.4], size=9)
caption(doc, '表 1-1  规范化分析')

h(doc, '1.3  有意的反规范化及其维护方式', 2)
p(doc, '“规范化”不是目的，可追溯与查询性能才是。以下三处有意保留冗余，并明确维护责任：')
table(doc, ['位置', '冗余内容', '为什么保留', '如何保证一致'], [
    ['batch_material', 'material_type、version_no', '审核要看到“当时提交的是哪一类材料的第几版”，'
                                              '若实时 join 材料表，材料改名或改类型会污染历史视图',
     '发起确认时一次性写入，此后只读；触发器禁止更新已冻结批次的清单'],
    ['batch_paper_snapshot', '标题、摘要、公开级别等', '同上：论文改标题不应改变已提交批次的审核对象',
     '写入即冻结；修改只能立新批次'],
    ['v_submission_overview', '确认人数、作者总数、最近更新时间', '总览页高频访问，不想每次前端算',
     '不落表，由视图实时聚合，因此不存在“统计值与明细不一致”的问题'],
], widths=[3.0, 3.6, 5.0, 4.4], size=8.5)
caption(doc, '表 1-2  反规范化点与维护方式')

# ---------------------------------------------------------------- 2
h(doc, '2  关系模式', 1, page_break=True)
p(doc, '下列 24 个关系模式由概念模型按文档 02 第 6 节的规则转换而来。记号约定：'
       '**下划线**为主键，蓝色为外键，括号后一行给出完整约束。')
for g in ['A', 'B', 'C', 'D', 'E', 'F']:
    h(doc, '2.%d  %s' % (ord(g) - 64, GRP_CN[g]), 2)
    for t in [x for x in TABLES if x['grp'] == g]:
        h(doc, '%s  %s（%d 列）' % (t['name'], t['cn'], len(t['cols'])), 3)
        schema_line(t)

# ---------------------------------------------------------------- 3
h(doc, '3  表结构总览', 1, page_break=True)
rows = []
for g in ['A', 'B', 'C', 'D', 'E', 'F']:
    for t in [x for x in TABLES if x['grp'] == g]:
        pk = ', '.join(c['n'] for c in t['cols'] if c['pk'])
        rows.append([g, t['name'], t['cn'], len(t['cols']),
                     len(t['fk']) + sum(1 for cf in M.COMPOSITE_FK if cf['table'] == t['name']),
                     len(t['uq']), len(t['ck']), pk])
table(doc, ['组', '表名', '中文名', '列数', '外键', '唯一', '检查', '主键'],
      rows, widths=[0.9, 4.2, 3.4, 1.1, 1.0, 1.0, 1.0, 3.6], size=8, align_center=[0, 3, 4, 5, 6])
caption(doc, '表 3-1  24 张表的规模与主键（共 %d 列、%d 个外键、%d 条检查约束）'
        % (ST['columns'], ST['fks'], ST['checks']))

# ---------------------------------------------------------------- 4
h(doc, '4  物理设计', 1)
h(doc, '4.1  存储引擎、字符集与时间', 2)
bullet(doc, '引擎 **InnoDB**：需要事务、行级锁与外键，MyISAM 不支持，直接排除')
bullet(doc, '字符集 **utf8mb4 / utf8mb4_0900_ai_ci**：中文姓名、论文标题、以及可能出现的表情符号都能存')
bullet(doc, '时间统一 **DATETIME**（不用 TIMESTAMP，避免 2038 年与随服务器时区变化的问题）；'
            '创建时间默认 `CURRENT_TIMESTAMP`，需要跟踪修改的表加 `ON UPDATE CURRENT_TIMESTAMP`')
bullet(doc, '长文本用 **TEXT**（摘要、理由、意见、参数文本），其余一律 VARCHAR 并给足长度')

h(doc, '4.2  主键与业务编号', 2)
p(doc, '所有表使用**无业务含义的自增代理键**（BIGINT UNSIGNED AUTO_INCREMENT）作主键；业务编号'
       '（工号 staff_no、批次号 batch_no、DOI 等）另设列并加唯一约束。理由有三：'
       '①业务编号可能改（如工号升位）；②代理键短且顺序写入，索引更紧凑；'
       '③外键引用代理键，不会因业务规则变化而级联修改。')

h(doc, '4.3  索引设计', 2)
p(doc, '索引分三类：主键（聚簇）、唯一键（承载业务规则，同时服务查询）、普通二级索引（服务外键关联'
       '与列表查询）。下表列出**为本系统四类典型查询**专门设计的索引：')
table(doc, ['索引名', '表', '列', '类型', '支撑的查询 / 理由'], [
    ['idx_submission_batch_status', 'submission_batch', 'status', '普通',
     '管理员待审列表：WHERE status IN (…)；配合 (paper_id, batch_no) 可按论文定位批次'],
    ['uk_submission_batch_active_paper_id', 'submission_batch', 'active_paper_id（生成列）', '唯一',
     '库层保证一论文同时只有一个未结束批次，同时可被“按论文查当前批次”命中'],
    ['PRIMARY', 'batch_author', 'batch_id, person_id', '主键（聚簇）',
     '作者待办：按 batch_id 定位名单、按 (batch_id, person_id) 取名单作者；也支撑确认记录的复合外键'],
    ['idx_batch_author_person_id', 'batch_author', 'person_id', '普通',
     '“我的待办”反向查询：WHERE person_id = ? 找所有所属批次'],
    ['uk_paper_author_paper_id_author_order', 'paper_author', 'paper_id, author_order', '唯一',
     '论文详情页按顺序列出作者；同时保证顺序不重复'],
    ['idx_experiment_result_result_version_id', 'experiment_result', 'result_version_id', '普通',
     '结果反向追溯入口：给定结果文件版本，定位 experiment_result 行，再回到运行与输入版本'],
    ['idx_experiment_run_code_version_id', 'experiment_run', 'code_version_id', '普通',
     '从代码版本反查使用它的所有实验运行'],
    ['idx_experiment_run_data_version_id', 'experiment_run', 'data_version_id', '普通',
     '从数据版本反查使用它的所有实验运行'],
    ['uk_material_version_material_id_version_no', 'material_version', 'material_id, version_no', '唯一',
     '材料版本列表与版本号唯一（业务不使用“最新版本”指针）'],
    ['idx_access_grant_granted_person_id', 'access_grant', 'granted_person_id', '普通',
     '“我的授权”与下载鉴权：按被授权人取有效授权，再判断具体 version_id'],
    ['idx_access_grant_version_id', 'access_grant', 'version_id', '普通',
     '按版本查授权记录、审批与撤销情况'],
    ['idx_operation_log_target_type_target_id', 'operation_log', 'target_type, target_id', '普通',
     '审计追溯：按对象类型与对象 ID 查全部操作（另有 idx_operation_log_created_at 支撑时间排序）'],
], widths=[5.0, 3.2, 3.2, 1.8, 4.8], size=8)
caption(doc, '表 4-1  面向四类查询的索引设计')

p(doc, '**索引不滥建的理由**：本系统写入远少于读取，但确认/送审是热点写事务，过多的二级索引会放大'
       '锁与写入成本。因此除主键与业务唯一键外，只为“外键列”和“列表页过滤列”建索引；'
       '低选择性的列（如 is_corresponding）不建索引。执行计划已由 sql/02-query.sql 的两条 `EXPLAIN` '
       '与 SQL 验收测试验证，实际访问路径见 docs/07-项目报告.docx 第 4.6 节。')

h(doc, '4.4  外键与删除策略', 2)
p(doc, '全部 53 个外键采用 **RESTRICT**（默认）：被引用的行存在时禁止删除父行。这与“历史不得删除”的'
       '业务要求一致——人员离职改状态、论文不物理删除、批次结束后仍可回查。'
       '不使用 CASCADE/SET NULL，是因为级联删除会静默销毁汇交历史，SET NULL 会把审计字段变成空值。'
       '论文、批次、材料等业务对象只允许“改状态/追加记录”，不提供物理删除入口。')

h(doc, '4.5  审计与状态触发器（P0，20 个）', 2)
p(doc, '外键 RESTRICT 只能阻止“父行被级联删除”，不能阻止对子表的直接 UPDATE/DELETE。为此在库层增加 '
       '20 个 P0 触发器：4 个把 confirmation_history / operation_log 固定为追加型；'
       '10 个守卫作者确认、批次作者、批次删除与终态原因；3 个由确认/批次状态自动写审计；'
       '3 个守卫访问申请与授权。应用账号同时按最小权限授权（见 sql/06-permission.sql）。')
table(doc, ['触发器', '时机', '作用', '错误码'], [
    ['trg_confirmation_history_no_update / _no_delete', 'BEFORE UPDATE / DELETE',
     '确认历史只追加，不允许改删', 'E4101'],
    ['trg_operation_log_no_update / _no_delete', 'BEFORE UPDATE / DELETE',
     '操作日志只追加，不允许改删', 'E4102'],
    ['trg_author_confirmation_no_delete', 'BEFORE DELETE', '确认记录不可删除，只能撤回/异议', 'E4103'],
    ['trg_author_confirmation_bi', 'BEFORE INSERT', '仅 PENDING_AUTHORS 可新增确认', 'E4118'],
    ['trg_author_confirmation_bu', 'BEFORE UPDATE', '仅 PENDING_AUTHORS/AUTHORS_CONFIRMED 可改确认', 'E4119'],
    ['trg_batch_author_no_insert / _no_update / _no_delete', 'BEFORE INSERT / UPDATE / DELETE',
     '名单仅 DRAFT 可增删改；batch_id/person_id 不可改；有确认/历史不可删', 'E4116/E4117/E4105/E4106'],
    ['trg_submission_batch_no_delete', 'BEFORE DELETE', '仅“空 DRAFT”批次可删；依次检查快照、材料、实验、送审', 'E4107/E4108/E4109'],
    ['trg_submission_batch_terminal_reason_bi / _bu', 'BEFORE INSERT / UPDATE',
     'WITHDRAWN/ARCHIVED 必须有 closed_at 与 close_reason', 'E4110'],
    ['trg_author_confirmation_ai / _au', 'AFTER INSERT / UPDATE',
     '写 confirmation_history 与 operation_log（同一事务）', '—'],
    ['trg_submission_batch_au', 'AFTER UPDATE', '批次状态变化写 operation_log', '—'],
    ['trg_access_request_restricted', 'BEFORE INSERT', 'PUBLIC 版本不允许申请；RESTRICTED 才可申请', 'E4201'],
    ['trg_access_grant_approved', 'BEFORE INSERT', '授权必须来自已批准申请，且版本/申请人一致', 'E4202/E4203/E4204'],
    ['trg_access_request_update_guard / trg_access_grant_update_guard', 'BEFORE UPDATE',
     '申请/授权的身份列不可改；状态与决定人只能按审批路径修改', 'E4205/E4206'],
], widths=[6.2, 4.2, 7.0, 3.0], size=8)
caption(doc, '表 4-2  P0 触发器清单（共 20 个）')

h(doc, '4.6  快照冻结触发器（P1，9 个）', 2)
p(doc, 'batch_paper_snapshot / batch_material / batch_experiment 三张快照表各需要 3 个触发器（BI/BU/BD），'
       '只允许在 DRAFT 批次写入，批次进入 PENDING_AUTHORS 后冻结。该组共 9 个，放在 '
       '`sql/04-trigger-p1.sql`，与 20 个 P0 触发器一起由 scripts/reset-db.js 在初始化时安装，'
       '因此交付版中非 DRAFT 批次的快照、材料清单与实验环境关联已由数据库层冻结。'
       '另有 3 个审计触发器（材料新版本、送审单创建、送审状态变化）在 `sql/04-trigger-audit.sql`，'
       '同样随初始化安装。')

h(doc, '4.7  数据类型选择说明', 2)
table(doc, ['类型', '用途', '为什么不用别的'], [
    ['BIGINT UNSIGNED', '代理主键、外键', 'INT 在材料/日志表上长期会溢出；UNSIGNED 扩大上限且避免负数脏值'],
    ['INT', '顺序号、版本号、序号', '够用且比 BIGINT 省空间'],
    ['VARCHAR(n)', '名称、标题、状态、枚举值', '定长 CHAR 浪费空间；TEXT 无法建前缀索引且排序慢'],
    ['CHAR(64)', 'SHA-256', '哈希定长，CHAR 比 VARCHAR 少一个长度字节且比较更快'],
    ['DATETIME', '全部时间列', 'TIMESTAMP 受时区与 2038 限制'],
    ['TEXT', '摘要、理由、意见、参数', '可能超过 VARCHAR 行长度限制'],
    ['JSON', 'operation_log.detail', '审计详情结构随动作而变，JSON 便于记录与查询'],
    ['TINYINT(1)', '布尔标记', 'MySQL 无原生 BOOLEAN，TINYINT(1) 是通行做法'],
], widths=[3.0, 4.6, 8.4], size=9)
caption(doc, '表 4-3  数据类型映射')

# ---------------------------------------------------------------- 5
h(doc, '5  完整性约束', 1, page_break=True)
h(doc, '5.1  约束总览', 2)
table(doc, ['约束类型', '数量', '承载的业务规则（举例）'], [
    ['主键 PK', '24', '每张表的唯一标识'],
    ['外键 FK', str(ST['fks']), '引用完整性；其中 2 个为复合外键，承载“有效对应关系”'],
    ['唯一 UK', str(sum(len(t['uq']) for t in TABLES)), '同论文作者不重复、顺序不重复；批次序号唯一；'
                                    '材料版本号在材料内唯一；一论文一未结束批次；一批次一送审单'],
    ['检查 CK', str(ST['checks']), '状态取值合法、顺序号 ≥ 1、退回必须填意见、时间先后合理等'],
    ['非空 NOT NULL', '除可空业务列外全部', '必填项缺失在库层即被拒绝'],
], widths=[3.0, 2.0, 11.0], size=9, align_center=[1])
caption(doc, '表 5-1  约束总览')

h(doc, '5.2  任务书点名约束的落实位置', 2)
table(doc, ['任务书要求', '实现方式', '违反时的报错（已实测）'], [
    ['同论文内作者不重复', 'uk_paper_author_paper_id_person_id', "Duplicate entry '…' for key "
                                                       "'uk_paper_author_paper_id_person_id'"],
    ['同论文内作者顺序不重复', 'uk_paper_author_paper_id_author_order', "Duplicate entry for key "
                                                          "'uk_paper_author_paper_id_author_order'"],
    ['批次序号唯一', 'uk_submission_batch_paper_id_batch_no', 'Duplicate entry for key …'],
    ['材料版本号唯一', 'uk_material_version_material_id_version_no', 'Duplicate entry for key …'],
    ['一论文同时仅一个未结束批次', '生成列 active_paper_id + 唯一键', "Duplicate entry '1' for key "
                                                     "'uk_submission_batch_active_paper_id'"],
    ['确认记录必须对应本批次名单内作者', '复合外键 (batch_id, person_id) → batch_author',
     'Cannot add or update a child row: a foreign key constraint fails'],
    ['重复提交', 'submission 的 uk_submission_batch_id', "Duplicate entry for key 'uk_submission_batch_id'"],
    ['实验引用的版本必须存在', 'experiment_run 三个外键 → material_version', 'Cannot add or update a child row …'],
    ['实验引用的版本类型正确', '由服务层校验（代码/数据/日志三类），并在批次快照中留痕'
     , '业务错误码 E4004'],
    ['状态取值合法', '每条 ck_<表>_status', "Check constraint 'ck_submission_batch_status' is violated"],
    ['确认历史/操作日志不可篡改', 'trg_confirmation_history_no_update/_no_delete、trg_operation_log_no_update/_no_delete',
     '业务错误码 E4101 / E4102'],
    ['确认写入门槛', 'trg_author_confirmation_bi/_bu', '业务错误码 E4118 / E4119'],
    ['名单与批次删除门槛', 'trg_batch_author_no_insert/_no_update/_no_delete、trg_submission_batch_no_delete',
     '业务错误码 E4105–E4109 / E4116 / E4117'],
    ['终态批次必须写原因', 'trg_submission_batch_terminal_reason_bi/_bu', '业务错误码 E4110'],
    ['访问申请与授权一致', 'trg_access_request_restricted、trg_access_grant_approved、两个 UPDATE 守卫',
     '业务错误码 E4201–E4206'],
], widths=[4.4, 6.0, 5.6], size=8)
caption(doc, '表 5-2  点名约束的落实位置与实测报错')

# ---------------------------------------------------------------- 6
h(doc, '6  视图', 1)
h(doc, '6.1  v_submission_overview（汇交总览）', 2)
p(doc, '面向任务书要求的“汇交总览”：一篇论文当前批次、确认人数、作者总数、审核状态、最近更新时间。'
       '全部字段由实时聚合得出，不落表。')
code(doc, VIEW_SQL.get('v_submission_overview', ''))
h(doc, '6.2  v_batch_confirmation_progress（确认进度）', 2)
p(doc, '支撑“作者确认明细”“研究所未完成确认论文”两类查询与进度看板：给定批次，直接得到作者总数、'
       '已确认数、异议数、未确认数。')
code(doc, VIEW_SQL.get('v_batch_confirmation_progress', ''))

# ---------------------------------------------------------------- 7
h(doc, '7  取值域（状态字典）', 1, page_break=True)
p(doc, '所有状态与类型列采用 VARCHAR + CHECK，取值如下。应用层与文档、SQL 脚本使用同一套常量。')
for name, items in M.ENUMS.items():
    table(doc, ['取值', '中文含义'], [[k, v] for k, v in items],
          widths=[5.0, 6.0], size=8.5)
    caption(doc, '表 7-%d  %s' % (list(M.ENUMS).index(name) + 1, name))

# ---------------------------------------------------------------- 8
h(doc, '8  与概念模型的对应关系', 1)
p(doc, '概念模型 24 个实体与关系模式 24 张表一一对应，无遗漏、无新增；'
       '唯一的“加表”是 operation_log（概念层记为对各类对象的“留痕”联系，落地时因一个对象类型字段'
       '无法直接做外键，改为独立的多态日志表，用 target_type + target_id 定位）。')
bullet(doc, '4 张局部 E-R 图 → 24 张表的实体归属：A 组 5 张、B 组 5 张、C 组 7 张、D 组 1 张、E 组 3 张、F 组 3 张')
bullet(doc, '22 条主要联系 → 其中 8 条落成独立表（person_role、paper_author、paper_maintainer、'
            'batch_author、batch_material、batch_experiment、author_confirmation、confirmation_history），'
            '其余落成外键列')
bullet(doc, '概念层的“有效对应关系”约束 → 2 个复合外键；概念层的“部分唯一”约束 → 1 个生成列 + 唯一键')

doc.save(OUT_DOC)
print('saved', OUT_DOC)

# ================================================================ XLSX
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

wb = Workbook()
HDR = PatternFill('solid', fgColor='1F3A5F')
HDR_F = Font(name='微软雅黑', size=10, bold=True, color='FFFFFF')
BODY_F = Font(name='微软雅黑', size=9)
MONO_F = Font(name='Consolas', size=9)
THIN = Side(style='thin', color='BFBFBF')
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(vertical='center', wrap_text=True)
CENTER = Alignment(horizontal='center', vertical='center')


def sheet(title, header, rows, widths, freeze='A2', mono_cols=()):
    ws = wb.create_sheet(title)
    ws.append(header)
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    for c in range(1, len(header) + 1):
        cell = ws.cell(row=1, column=c)
        cell.fill = HDR
        cell.font = HDR_F
        cell.alignment = CENTER
        cell.border = BOX
    ws.row_dimensions[1].height = 24
    for r in rows:
        ws.append(list(r))
    for r in range(2, ws.max_row + 1):
        for c in range(1, len(header) + 1):
            cell = ws.cell(row=r, column=c)
            cell.font = MONO_F if c in mono_cols else BODY_F
            cell.border = BOX
            cell.alignment = WRAP
    ws.freeze_panes = freeze
    ws.auto_filter.ref = 'A1:%s%d' % (get_column_letter(len(header)), ws.max_row)
    return ws


# --- 封面
ws = wb.active
ws.title = '说明'
ws.column_dimensions['A'].width = 22
ws.column_dimensions['B'].width = 86
ws['A1'] = '科研论文原始数据汇交管理平台'
ws['A1'].font = Font(name='微软雅黑', size=18, bold=True, color='1F3A5F')
ws.merge_cells('A1:B1')
ws['A2'] = '数据字典（V1.0）'
ws['A2'].font = Font(name='微软雅黑', size=13, color='595959')
ws.merge_cells('A2:B2')
rows = [
    ('库名', 'paper_submission（科研论文原始数据汇交管理平台）'),
    ('数据库版本', 'MySQL 8.0.45 / InnoDB / utf8mb4_0900_ai_ci'),
    ('统计', '24 张表、%d 个字段、%d 个外键、%d 条 CHECK 约束、%d 个视图'
     % (ST['columns'], ST['fks'], ST['checks'], ST['views'])),
    ('生成方式', '由 build/spec_model.py（模型单一事实来源）自动导出，改模型后重跑脚本即可同步'),
    ('工作表', '01 表清单 / 02 字段清单 / 03 约束清单 / 04 视图 / 05 取值域'),
    ('字段说明', '“可空”为“是”表示允许 NULL；“生成列”列为表达式时表示该列由数据库计算得出，不可直接写入'),
    ('版本日期', '2026-11'),
]
for i, (k, v) in enumerate(rows, start=4):
    ws.cell(row=i, column=1, value=k).font = Font(name='微软雅黑', size=10, bold=True)
    c = ws.cell(row=i, column=2, value=v)
    c.font = Font(name='微软雅黑', size=10)
    c.alignment = Alignment(wrap_text=True, vertical='center')

# --- 01 表清单
rows = []
for g in ['A', 'B', 'C', 'D', 'E', 'F']:
    for t in [x for x in TABLES if x['grp'] == g]:
        rows.append([g, t['name'], t['cn'], len(t['cols']),
                     len(t['fk']) + sum(1 for cf in M.COMPOSITE_FK if cf['table'] == t['name']),
                     len(t['uq']), len(t['ck']),
                     ', '.join(c['n'] for c in t['cols'] if c['pk']), t.get('note', '')])
sheet('01 表清单', ['组', '表名', '中文名', '列数', '外键数', '唯一键数', 'CHECK 数', '主键列', '说明'],
      rows, [5, 24, 18, 7, 8, 9, 9, 26, 70], mono_cols=(2, 8))

# --- 02 字段清单
rows = []
for g in ['A', 'B', 'C', 'D', 'E', 'F']:
    for t in [x for x in TABLES if x['grp'] == g]:
        fkmap = {f['col']: f for f in t['fk']}
        for i, c in enumerate(t['cols'], start=1):
            fk = fkmap.get(c['n'])
            rows.append([t['name'], t['cn'], i, c['n'], c['cn'], c['t'], '否' if c['nn'] else '是',
                         c['d'] or '', '是' if c['ai'] else '', c['gen'] or '',
                         'PK' if c['pk'] else '', ('%s(%s)' % (fk['ref_table'], fk['ref_col'])) if fk else '',
                         '是' if c.get('on_update') else ''])
sheet('02 字段清单', ['表名', '表中文名', '序号', '字段名', '字段中文名', '数据类型', '可空', '默认值',
                 '自增', '生成列表达式', '主键', '外键引用', '随行更新'],
      rows, [24, 16, 6, 26, 20, 20, 6, 16, 6, 30, 6, 24, 9], mono_cols=(1, 4, 6, 8, 10, 12))

# --- 03 约束清单
rows = []
for t in TABLES:
    pk_cols = [c['n'] for c in t['cols'] if c['pk']]
    if pk_cols:
        rows.append(['主键', 'pk_%s' % t['name'], t['name'], ', '.join(pk_cols), 'PRIMARY KEY', ''])
    for u in t['uq']:
        rows.append(['唯一', 'uk_%s_%s' % (t['name'], '_'.join(u)), t['name'], ', '.join(u),
                     'UNIQUE KEY', ''])
    for f in t['fk']:
        rows.append(['外键', 'fk_%s_%s' % (t['name'], f['col']), t['name'], f['col'],
                     '%s → %s(%s)' % (f['col'], f['ref_table'], f['ref_col']),
                     'ON DELETE ' + f.get('on_delete', 'RESTRICT')])
    for cf in [x for x in M.COMPOSITE_FK if x['table'] == t['name']]:
        rows.append(['外键', 'fk_%s_batch_author' % t['name'], t['name'], ', '.join(cf['cols']),
                     '(%s) → %s(%s)' % (', '.join(cf['cols']), cf['ref_table'], ', '.join(cf['ref_cols'])),
                     'ON DELETE ' + cf.get('on_delete', 'RESTRICT')])
    for ck in t['ck']:
        name, col, expr = ck
        rows.append(['检查', name, t['name'], col or '（表级）', expr, ''])
sheet('03 约束清单', ['类型', '约束名', '表', '列', '定义', '动作'], rows,
      [7, 40, 24, 26, 52, 22], mono_cols=(2, 3, 4, 5))

# --- 04 视图
rows = []
for v in M.VIEWS:
    rows.append([v['name'], v['cn'], v.get('note', ''), v['sql'].strip()])
sheet('04 视图', ['视图名', '中文名', '用途', '定义 SQL'], rows, [30, 24, 50, 90], mono_cols=(1, 4))
ws = wb['04 视图']
for r in range(2, ws.max_row + 1):
    ws.row_dimensions[r].height = 150

# --- 05 取值域
rows = []
for name, items in M.ENUMS.items():
    for k, v in items:
        rows.append([name, k, v])
sheet('05 取值域', ['枚举名', '取值', '中文含义'], rows, [26, 24, 26], mono_cols=(1, 2))

wb.save(OUT_XLS)
print('saved', OUT_XLS)
