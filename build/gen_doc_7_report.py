# -*- coding: utf-8 -*-
"""生成 docs/07-项目报告.docx。

数据来源：
  build/spec_model.py  —— 数据库表、字段、约束、视图与统计口径
  tests/last-run-main.log / tests/last-run-sql.log —— 最近一次可复跑测试的实际结果
  docs/04-功能界面设计说明.docx —— 界面设计原则与 UI 编号
  README.md / docs/06-部署说明.md —— 运行方式、演示账号与部署口径

运行：python build/gen_doc_7_report.py
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'build'))
os.chdir(ROOT)

from docx.oxml import OxmlElement
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt

from docx_util import (new_doc, h, p, bullet, num, table, caption, image, code,
                       set_font, SONG, HEI, MONO, BLUE, GRAY)
import spec_model as M

OUT = os.path.join(ROOT, 'docs', '07-项目报告.docx')
doc = new_doc()
doc.core_properties.title = '科研论文原始数据汇交管理平台项目报告'
doc.core_properties.author = '数据库系统概论课程设计小组'
doc.core_properties.subject = '数据库系统概论课程大作业'
doc.core_properties.comments = '由 build/gen_doc_7_report.py 根据权威模型与测试日志生成'


def center(text, size=12, bold=False, name=SONG, color=None, before=0, after=0):
    par = doc.add_paragraph()
    par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    par.paragraph_format.space_before = Pt(before)
    par.paragraph_format.space_after = Pt(after)
    set_font(par.add_run(text), name, size, bold=bold, color=color)
    return par


def tab(header, rows, widths, cap, size=9, align_center=None):
    cap_par = caption(doc, cap, kind='表')
    cap_par.paragraph_format.keep_with_next = True
    return table(doc, header, rows, widths=widths, size=size, align_center=align_center)


def fig(path, width, cap):
    img_par = image(doc, os.path.join(ROOT, path), width_cm=width, cap=cap)
    img_par.paragraph_format.keep_with_next = True


def pk_cols(t):
    """主键列由列标记派生（spec_model 的表字典没有 pk 字段）。"""
    return [c['n'] for c in t['cols'] if c.get('pk')]


def schema_line(t):
    """输出一行关系模式：表名(属性...)，PK 下划线，FK 蓝色，生成列标 [G]。"""
    par = doc.add_paragraph()
    pf = par.paragraph_format
    pf.left_indent = Pt(6)
    pf.space_before = Pt(3)
    pf.space_after = Pt(1)
    pf.keep_together = True
    set_font(par.add_run(t['name']), MONO, 9.2, bold=True, color=BLUE)
    set_font(par.add_run('  ' + t['cn'] + '('), SONG, 9.2)
    fk_cols = {fk['col'] for fk in t['fk']}
    for cfk in M.COMPOSITE_FK:
        if cfk['table'] == t['name']:
            fk_cols.update(cfk['cols'])
    for i, col in enumerate(t['cols']):
        if i:
            set_font(par.add_run(', '), SONG, 9.2)
        run = par.add_run(col['n'])
        set_font(run, MONO, 9.2, bold=False, color=(BLUE if col['n'] in fk_cols else None))
        if col['pk']:
            run.font.underline = True
        if col['gen']:
            set_font(par.add_run(' [G]'), SONG, 7.5, color=GRAY)
    set_font(par.add_run(')'), SONG, 9.2)
    parts = []
    pks = pk_cols(t)
    if pks:
        parts.append('PK ' + ', '.join(pks))
    n_composite = sum(1 for cfk in M.COMPOSITE_FK if cfk['table'] == t['name'])
    if t.get('fk') or n_composite:
        parts.append('FK ' + str(len(t.get('fk', [])) + n_composite))
    if t.get('uq'):
        parts.append('UQ ' + str(len(t['uq'])))
    if t.get('ck'):
        parts.append('CHECK ' + str(len(t['ck'])))
    if t.get('idx'):
        parts.append('索引 ' + str(len(t['idx'])))
    note = doc.add_paragraph()
    note.paragraph_format.left_indent = Pt(18)
    note.paragraph_format.space_before = Pt(0)
    note.paragraph_format.space_after = Pt(3)
    set_font(note.add_run('  '.join(parts)), SONG, 8.2, color=GRAY)
    return par


# ============================================================ 封面
for _ in range(3):
    p(doc, '', indent=False, space_after=0)
center('2026—2027 学年  数据库系统概论课程大作业', 13, color=GRAY, after=32)
center('科研论文原始数据汇交管理平台', 25, bold=True, name=HEI, color=BLUE, after=14)
center('项目报告', 18, bold=True, name=HEI, after=62)
center('文档版本：V1.0（最终交付）', 12, after=8)
center('编写日期：2026 年 12 月', 12, after=8)
center('演示环境：MySQL 8.0.45 / Node.js v24.16.0', 11, color=GRAY, after=88)
center('课程设计小组', 12, after=6)
center('成员一（组长） · 成员二 · 成员三 · 成员四', 11, color=GRAY)
doc.add_page_break()

# ============================================================ 摘要
h(doc, '摘要', 1)
p(doc, '本平台面向一个研究所，管理科研论文从草稿、材料版本、作者确认、批次送审、审核归档到版本级共享访问的全过程。系统的核心约束是：批次发起确认时冻结论文信息、作者名单与顺序、材料版本清单和实验环境快照；所有作者（含负责人）必须逐人确认，确认只能由本人发起；作者名单或本轮材料一旦变化，必须结束旧批次并新建批次重新确认；旧文件、旧确认和旧审核记录不可覆盖或删除；授权精确到具体材料版本，新增版本不自动继承。')
p(doc, '数据库采用 MySQL 8.0（InnoDB），共 24 张基表、205 个字段、53 个外键（全部 ON DELETE/UPDATE RESTRICT）、28 条 CHECK、21 个唯一约束、2 个视图、1 个承担实际业务的存储过程与 32 个触发器（20 个 P0 规则触发器、9 个 P1 快照冻结触发器、3 个审计触发器）。应用采用 Node.js 24 + Express 4 + mysql2 三层后端与原生 HTML/CSS/JS 单页前端；文件内容保存在本地文件系统，数据库保存 storage_key 与 SHA-256 等元数据，下载接口每次现场校验版本级授权。')
p(doc, '验收以可复跑的自动化测试为依据：29 项 HTTP 端到端测试、33 项 SQL 对象/约束/过程测试与 35 项交付物一致性检查，最近一次结果分别为 29/29、33/33、35/35。主流程 6 步与 A–G 七类异常/并发场景均有对应的前置数据、操作步骤、预期结果和实际结果，详见第 7 章。**关键词：** 科研数据汇交；批次冻结；作者确认；版本管理；存储过程；触发器；访问控制')

# ============================================================ 1 项目概述
h(doc, '1  项目概述', 1, page_break=True)
h(doc, '1.1  背景与建设目标', 2)
p(doc, '科研论文的原始数据汇交不同于普通的文件网盘：同一篇论文会经历初稿、投稿稿、修改稿、录用稿等多个版本，论文在送审前必须由全体作者确认，作者对确认内容有异议时要退回，修改后必须重新确认；实验数据、代码、配置、日志和结果之间必须保持“当时实际使用版本”的可追溯关系。平台用数据库约束和事务把这些规则固化下来，而不是依赖操作人员的记忆。')
p(doc, '基础版面向一个研究所，支持内部成员与外部作者协作。系统将人员档案、登录账号与角色分离；作者身份本身不授予管理权限，管理权限必须来自研究所管理员或论文负责人的明确角色与关系。外部作者与内部作者在确认权和确认要求上完全一致，正式材料的审核由主管研究所管理员负责。')
bullet(doc, '**登记而非执行**：平台只登记实验目的、方案、每次运行的代码/数据/日志版本、参数、软硬件环境、起止时间、状态与日志，不调度执行实验。实验结果的图号和结论必须能反向追溯到具体运行。')
bullet(doc, '**批次是冻结单元**：发起确认即冻结，之后论文或材料修改只能形成新版本并由新批次携带；旧批次的快照、确认和审核记录保持可查。')
bullet(doc, '**版本是权限单元**：材料版本只追加不覆盖；访问申请和授权绑定 version_id；下载接口每次校验论文公开范围、版本访问级别和授权有效期，获批某一个版本不代表可以下载其他材料或其他版本。')
bullet(doc, '**数据库承担规则的一部分**：唯一约束、复合外键、生成列、CHECK、触发器与存储过程共同保证硬约束；服务层负责角色与可见性判断、跨表类型校验和友好错误信息。')
p(doc, '实现以基础要求为验收主线，提高要求只作为基础之上的可解释取舍，不用提高功能替代基础功能的正确性。项目的交付重点是：流程状态必须合法、历史必须可回查、越权必须被后端拒绝、并发下不能出现不一致、所有结果都必须可复现。')

h(doc, '1.2  技术路线与运行环境', 2)
p(doc, '数据库使用 MySQL 8.0 的 InnoDB、CHECK 约束与生成列；应用采用 Express 4 与 mysql2，所有业务 SQL 参数化，业务逻辑在 service 层，访问控制集中在 app/access.js；前端不引入框架和构建工具，按登录会话和权限动态渲染菜单与按钮。')
tab(['层次', '选型与版本', '说明'], [
    ['数据库', 'MySQL 8.0.45（要求 8.0.16+）；InnoDB；utf8mb4_0900_ai_ci', '需要 CHECK、生成列、事务与外键；应用账号按最小权限授权'],
    ['应用运行时', 'Node.js v24.16.0；npm 11.13.0', 'Windows PowerShell 下使用 npm.cmd，避免 npm.ps1 被执行策略拦截'],
    ['后端依赖', 'express 4.22.3、mysql2 3.27.0、bcryptjs 3.0.3、multer 2.5.0', '无 Java/.NET、Redis、消息队列或外部对象存储'],
    ['前端', '原生 HTML/CSS/JS 单页（public/）', '无构建步骤；菜单与按钮按角色、论文关系和批次状态动态收敛'],
    ['文件存储', '本地文件系统 storage/；数据库保存 storage_key、文件名、格式、大小与 SHA-256', '演示种子文件在 storage/seed；上传文件在 storage/uploads；文件不入库'],
    ['脚本与测试', 'sql/01～06；scripts/reset-db.js；tests/run-tests.js、tests/run-sql-tests.js', '执行顺序见附录 A；最近一次日志保留在 tests/last-run-*.log']
], [2.0, 7.0, 6.5], '表 1-1  技术选型与运行环境')

h(doc, '1.3  交付成果', 2)
p(doc, '课程要求提交的六项成果全部落在仓库中。设计文档与数据字典作为支撑材料一并提供：docs/01 为任务书，docs/02 含 4 张局部 E-R 图与总体关系图，docs/03 含逻辑结构设计与数据字典，docs/04 为功能界面设计说明，docs/05 为阶段汇报。')
tab(['交付项', '位置', '主要内容'], [
    ['项目报告', 'docs/07-项目报告.docx（本文件）', '需求与角色权限、状态流转、E-R、关系模式、数据字典摘要、规范化、索引、SQL 编程、应用实现、测试、部署、演示与分工'],
    ['数据库脚本', 'sql/01-schema.sql、02-query.sql、03-proc.sql、04-*.sql、05-test.sql、06-permission.sql', '建表/视图、查询与 EXPLAIN、存储过程、三类触发器、演示种子、最小权限授权'],
    ['应用程序源码', 'app/、public/、scripts/、package.json', 'Express 三层后端、原生单页前端、数据库重置与种子文件生成'],
    ['测试材料', 'tests/、tests/README.md、tests/last-run-main.log、tests/last-run-sql.log', '29 项 HTTP 验收、33 项 SQL 测试、7 类异常/并发夹具与可重复运行说明'],
    ['部署说明', 'docs/06-部署说明.md', '环境要求、配置、初始化、启动、账号、文件存储、测试、故障排查'],
    ['演示与分工', '本报告第 9 章；docs/01 表 7-1', '6 步演示路径、A–G 异常现场应对、成员一至四的负责内容与答辩要点']
], [2.1, 5.6, 7.8], '表 1-2  六项交付成果与位置')

h(doc, '1.4  报告结构', 2)
p(doc, '第 2 章说明需求、角色权限、主流程、状态机、访问口径与操作前置条件；第 3 章给出以 Chen 记号表达的 4 张局部 E-R 图与总体关系图；第 4 章由 E-R 模型导出 24 个关系模式，并说明数据字典、完整性约束、规范化与冗余维护、索引与执行计划；第 5 章说明视图、查询、存储过程、触发器、权限与事务边界；第 6 章说明应用架构、模块与界面覆盖；第 7 章给出主流程与 A–G 异常的可复现验证及结果；第 8 章摘要部署方式与演示账号；第 9 章给出演示路径和团队分工；第 10 章说明设计边界与不足；附录 A 给出脚本执行顺序与错误码索引。')

# ============================================================ 2 需求与总体方案
h(doc, '2  需求分析、角色权限与流程状态', 1, page_break=True)
h(doc, '2.1  五类角色与权限边界', 2)
p(doc, '角色不是人员类别：person 表记录人员档案，account 表记录登录信息，role 表列出角色定义，person_role 表记录“谁在什么时候被授予/撤销了什么角色”。同一个人员可以同时具有 PAPER_OWNER 与 CO_AUTHOR 等角色；论文负责人、共同作者等角色只说明“具备这种身份”，具体能操作哪篇论文还要结合 paper.owner_person_id、paper_author、paper_maintainer 等关系判断。系统在服务端统一执行“角色 ∧ 与论文的关系 ∧ 操作前置状态”三重判断，界面收起按钮只是体验优化。')
tab(['角色编码', '中文名称', '主要职责', '明确不应做的事'], [
    ['INSTITUTE_ADMIN', '研究所管理员', '维护本所研究所信息、人员档案、账号、角色分配与变更；发送确认/提交提醒；受理、审核本所批次；审批共享申请；查看本所操作日志', '不能替作者确认；不能修改论文/材料版本；不能在未受理时直接作出审核结论；不能审批其他研究所的申请'],
    ['PAPER_OWNER', '论文负责人', '创建与维护论文、论文作者名单、维护成员；上传材料新版本；登记实验与运行；发起批次、提交送审、在允许状态整体撤回', '不能伪造作者确认；不能代替管理员受理或审核；进入 IN_REVIEW 后不能撤回'],
    ['CO_AUTHOR', '共同作者', '只在本批次作者名单中对自己的确认/撤回/异议负责；可查看自己参与的论文', '不因作者身份获得材料上传、批次提交、管理员审核或共享审批权'],
    ['MAINTAINER', '授权维护成员', '在 paper_maintainer 指定 scope（MATERIAL / EXPERIMENT / ALL）内维护材料或实验', '不能确认作者身份、提交送审或审批共享；必须同时持有有效 MAINTAINER 角色且维护记录未撤销'],
    ['DATA_USER', '数据使用者', '查看自己可发现的论文与版本；对 RESTRICTED 版本提出访问申请；下载获批版本', '不是作者，不能确认他人批次、不能审批申请、不能获得未获批版本']
], [2.6, 2.0, 6.3, 4.6], '表 2-1  五类角色及其权限边界')
p(doc, '人员档案与账号分离：人员可以离所（person.status=LEFT）而历史作者关系仍然保留；账号可以停用（account.status=DISABLED）；账号必须绑定唯一人员；人员角色通过 person_role 授予/撤销并保留记录。登录态过期、账号停用、人员离所或密码重置后，服务会撤销该账号的会话；所有敏感操作都会在服务端重新检查权限，而不是信任前端传来的 person_id 或角色。')
p(doc, '项目成员的可见性按文档约定计算：论文负责人 + 当前 paper_author 作者 + 持有有效 MAINTAINER 角色且 paper_maintainer 未撤销的维护成员。早期“因没有项目成员表而把 PROJECT 级别 fail-closed 成仅负责人/管理员”的阶段口径已经废弃，docs/00 与本报告使用同一口径；其他角色即使能够浏览论文元数据，下载 RESTRICTED 版本也仍需该版本的有效授权。')

h(doc, '2.2  功能覆盖', 2)
p(doc, '平台按“汇交—确认—送审—归档—追溯—共享”的业务链组织功能。每个功能域都同时提供数据库支撑、服务端检查与界面入口，不依赖直接手工改库完成业务流程。')
tab(['功能域', '关键能力', '落点'], [
    ['登录与个人待办', '账号密码登录、会话保持、按角色显示工作台；作者看到自己的待确认批次，负责人看到待提交批次，管理员看到待受理/审核', 'UI-00、UI-01；/api/auth/login、/api/me；overview 查询'],
    ['研究所与人员账号', '本所信息、人员档案（类别/职称/年级/加入与离所日期/在所状态）、账号启停、角色分配与撤销；离所和停用保留历史；界面可完成所有维护', 'UI-12；institute、person、account、person_role；admin 服务'],
    ['论文项目与作者', '创建论文；维护作者顺序、通讯作者、单位、内外部作者；维护成员；按负责人、作者、汇交状态查询', 'UI-02、UI-03；paper、paper_author、paper_maintainer'],
    ['材料版本', '13 类材料；新版本只追加不覆盖；记录类型、版本号、文件名、格式、大小、storage_key、SHA-256、上传人、时间、修改说明；访问级别', 'material、material_version；上传接口与下载接口；P1/审计触发器'],
    ['汇交批次与确认', '建立 DRAFT 批次并冻结快照；发起确认；作者逐人确认、撤回、异议；看板显示已确认/总数/未确认/异议人员并支持状态筛选', 'UI-04、UI-05；submission_batch、batch_*、author_confirmation、confirmation_history'],
    ['确认提醒', '管理员在 PENDING_AUTHORS 时向未确认作者、在 AUTHORS_CONFIRMED 时向负责人发送站内提醒；提醒进入个人待办并写操作日志，不改变批次状态', 'UI-01、UI-04、UI-06；operation_log 的 BATCH_REMIND；POST /api/batches/:id/remind'],
    ['送审与审核', '负责人提交送审；管理员受理；通过归档或填写意见退回；审核看板显示待办与进度', 'UI-06；sp_submit_batch_for_review；submission；批次状态机'],
    ['归档与历史回查', '查看归档批次当时冻结的论文信息、作者名单、材料版本、确认与审核结论；归档不自动公开', 'UI-10；batch_* 快照与旧批次只读规则'],
    ['实验登记与追溯', '登记实验目的/方案/指标；每次运行记录实际代码/数据/日志版本、参数、软硬件环境、起止时间、状态与日志；结果关联运行并可记录图号与结论', 'UI-07；experiment、experiment_run、experiment_result'],
    ['共享访问', '按具体版本申请；管理员审批并记录理由、审批人、时间、结论与获准范围；授权可设有效期/撤销；下载时现场检查版本级权限', 'UI-08、UI-09；access_request、access_grant；下载接口'],
    ['操作审计', '作者确认、材料新版本、送审创建、受理、通过/退回、批次状态变化等关键动作留痕；审计只读', 'UI-11；operation_log；20 P0 + 3 审计触发器']
], [2.4, 7.4, 5.7], '表 2-2  功能覆盖与实现落点')
p(doc, '论文查询同时支持关键字、负责人/作者、汇交状态等过滤；确认看板按批次状态筛选并列出未确认人员；实验追溯既能从运行查材料版本，也能从结果文件反查运行、代码/数据/日志版本与所属批次。界面合并了同一业务链上的部分页面（如审核看板进入批次详情完成受理/审核、共享访问页合并我的申请与管理员审批），但所有能力均可通过界面完成。')

h(doc, '2.3  主流程六步与初始演示数据', 2)
p(doc, '演示数据由 sql/05-test.sql 与 scripts/reset-db.js 生成，固定包含一个研究所、一名研究所管理员、一篇 4 作者论文（3 位内部作者 + 1 位外部作者）、1 名非作者数据使用者与 1 个对照项目。论文 1 的 8 项材料各自有 V1，实验 run1 已登记但软件环境故意缺少关键软件版本；batch1 初始为 PENDING_AUTHORS，4 位作者中 3 位已确认、周文彬（外部作者）未确认。')
p(doc, '**（1）建档与登记。** 管理员维护研究所、人员、账号与角色。负责人李明远创建论文 1，设置 4 位作者顺序、通讯作者、内部/外部作者和单位；上传论文初稿及其他材料 V1；登记实验 run1，填写参数、软硬件环境（故意不完整），并把代码、原始数据、日志等材料版本关联到运行。此时尚未发起确认。')
p(doc, '**（2）发起第一批次。** 负责人发起确认，系统冻结论文信息、作者名单及顺序、公开范围、材料版本清单与实验运行快照，batch1 进入 PENDING_AUTHORS。作者逐一确认，当 3/4 已确认时，负责人提交会返回 E4001，管理员在未送审时受理/审核返回 E4002，且不能代替作者确认；管理员此时可以在批次详情或审核看板发送站内提醒，未确认作者的工作台会出现管理员提醒，其他已确认作者和负责人不会看到该确认提醒。')
p(doc, '**（3）完成确认并送审受理。** 最后一位作者确认后，batch1 进入 AUTHORS_CONFIRMED；负责人提交，送审单 status=SUBMITTED、batch1 进入 PENDING_REVIEW；管理员受理，送审单 status=ACCEPTED、batch1 进入 IN_REVIEW。受理前管理员只能查看进度与提醒，不能直接作出审核结论。')
p(doc, '**（4）审核退回。** 管理员发现 run1 的运行环境说明缺少关键软件版本（PyTorch/CUDA 等），不能可靠复现，填写审核意见后作出 REJECT；batch1=REJECTED、submission=DECIDED/REJECT。负责人上传新的环境说明 README V2（新版本而不是覆盖旧版本），审计记录 MATERIAL_VERSION_CREATE；旧批次仍然显示它当时冻结的材料与环境说明。')
p(doc, '**（5）第二批次重新确认并归档。** 负责人创建 batch2，冻结当前论文信息、4 位作者和当前材料版本清单（含 README V2）；4 位作者全部重新确认，负责人提交，管理员受理并 APPROVE，batch2=ARCHIVED。回查 batch1 仍为 REJECTED，且快照、8 项旧材料、4 位作者确认与确认历史均未变化；归档不自动改变论文公开级别。')
p(doc, '**（6）版本级共享与反向追溯。** 非作者数据使用者王晓申请论文 1 的原始数据 V2（version 10），管理员批准并设置有效期，下载接口现场检查后只允许下载该版本；同一材料的旧版本、后续新版本及其他项目的受限版本都被拒绝。从结果文件可以反查 experiment_result → experiment_run → 实际代码/数据/日志版本 → 参数与环境 → 关联批次。每一步的测试编号与实际日志见第 7 章。')

h(doc, '2.4  批次状态机', 2)
p(doc, '批次有 9 个状态。DRAFT、PENDING_AUTHORS、AUTHORS_CONFIRMED、PENDING_REVIEW、IN_REVIEW 是未结束状态；OBJECTION、REJECTED、WITHDRAWN、ARCHIVED 是终态。submission_batch 的生成列 active_paper_id 仅在未结束状态取 paper_id，并配唯一约束 uk_submission_batch_active_paper_id，从数据库层保证“同一论文同一时间只有一个未结束批次”。')
fig('figures/state-batch.png', 15.0, '图 2-1  汇交批次状态机')
tab(['状态', '含义', '进入与离开条件'], [
    ['DRAFT', '草稿；尚未发起确认，可维护快照、名单、材料与实验关联', '负责人发起确认且前置条件通过 → PENDING_AUTHORS；无子记录的草稿可删除'],
    ['PENDING_AUTHORS', '等待共同作者逐人确认；无确认记录即表示未确认', '全部作者确认 → AUTHORS_CONFIRMED；作者撤回本人确认保持本状态；负责人整体撤回 → WITHDRAWN；任一作者提出异议 → OBJECTION'],
    ['AUTHORS_CONFIRMED', '所有作者已确认，等待负责人提交送审', '提交成功 → PENDING_REVIEW；作者撤回本人确认 → PENDING_AUTHORS；负责人整体撤回 → WITHDRAWN'],
    ['PENDING_REVIEW', '已生成送审单，等待管理员受理', '管理员受理 → IN_REVIEW；负责人整体撤回 → WITHDRAWN；管理员不能跳过受理直接审核'],
    ['IN_REVIEW', '管理员已受理，审核中', '管理员 APPROVE → ARCHIVED；管理员 REJECT → REJECTED；负责人不得撤回'],
    ['OBJECTION', '本轮存在异议，本轮结束', '终态；有异议应结束旧批次，修改后新建批次重新确认'],
    ['REJECTED', '审核退回；保留审核意见与旧批次记录', '终态；修改论文/材料后新建批次'],
    ['WITHDRAWN', '负责人整体撤回本轮', '终态；重新提交应新建批次'],
    ['ARCHIVED', '审核通过并归档；不自动公开', '终态；归档批次不可改状态，旧档不被新批次覆盖']
], [2.7, 6.4, 6.4], '表 2-3  九种批次状态与迁移条件', size=8.6)
p(doc, '状态迁移由服务层与触发器共管：服务层拒绝非法前置状态并返回统一错误码；P0 触发器在数据库层拒绝绕过服务的写入，例如 author_confirmation 只允许在 PENDING_AUTHORS 或 AUTHORS_CONFIRMED 时写入（E4118/E4119），非 DRAFT 批次的名单不能增改（E4116/E4117），名单作者一旦有确认/历史不能删除（E4106），终态必须填写关闭原因（E4110）。P1 触发器把快照、名单、材料清单、实验快照冻结在 DRAFT 阶段，批次一旦发起确认就不能被改写。旧批次的确认、审核、材料版本和实验环境快照均按当时内容保留，任务书要求的“旧文件/实验/确认/审核记录不得覆盖或删除”由此得到保证。')
p(doc, '在 PENDING_REVIEW 时负责人可以整体撤回：送审单保留原 SUBMITTED 记录，批次结束，不再允许受理，也不伪造审核结论；进入 IN_REVIEW 后只能由管理员退回或通过。一个批次结束时，终态写入 closed_at 与 close_reason。新的确认内容必须新建批次，旧批次确认不可复用；数据库唯一约束会使并发创建第二个未结束批次在插入阶段失败，应用将其映射为状态冲突。')

h(doc, '2.5  论文公开范围与版本级授权', 2)
p(doc, '“论文能否被发现”与“某个材料版本能否下载”是两层判断。论文有公开级别（PUBLIC / INSTITUTE / PROJECT / PRIVATE），材料版本另有访问级别（PUBLIC / RESTRICTED）；即使论文可被发现，下载 RESTRICTED 版本仍需持有该版本的有效授权（负责人、同所管理员直通）。公开版本无需申请，对公开版本发起访问申请会被触发器以 E4201 拒绝。')
tab(['论文公开级别', '可见范围', 'RESTRICTED 版本下载条件'], [
    ['PUBLIC', '平台内所有启用且在有效期内的登录账号', '负责人、同所管理员，或该版本的有效 access_grant 持有人；授权不继承其他版本'],
    ['INSTITUTE', '与论文同一研究所的有效人员账号', '同上；其他研究所账号仍被拒绝'],
    ['PROJECT', '论文负责人 + 当前 paper_author 作者 + 有效 MAINTAINER 且未撤销的维护成员', '同上；作者/维护成员身份也不能替代 RESTRICTED 版本的授权'],
    ['PRIVATE', '无一般受众；负责人、同所管理员可管理，特定版本授权人只能看到被授权的版本视图', '同上；被授权人仅能看到被授权版本，不能看到其他材料、作者名单或批次元数据']
], [2.3, 7.2, 6.0], '表 2-4  论文公开范围与版本级下载口径')
p(doc, 'access_request 记录申请人、理由、申请状态与审批结论；access_grant 才承载真正的版本级授权，并记录 request_id、version_id、被授权人、审批人、生效/失效时间、撤销时间与下载次数。授权精确定位到 version_id：同一材料的新版本不会自动继承；有效授权还需满足未撤销、当前时间在有效期内。下载接口每次现场校验，若授权过期/撤销/版本不符返回 E4005，跨项目访问返回 E4003，不能靠旧下载链接或前端置灰绕过。')
p(doc, '同一申请人对同一待审批版本重复申请是幂等的（返回同一请求），不会生成多条待审批记录；申请通过后同一请求最多生成一条 access_grant（uk_access_grant_request_id）。驳回必须填写意见；审批人必须是同所管理员，且只有 PENDING 申请可以审批。授权被撤销或过期后，授权列表不再展示为有效，下载接口立即拒绝。')

h(doc, '2.6  关键操作的前置条件与失败处理', 2)
p(doc, '下表列出验收中最容易发生越权或状态错位的操作。无论操作用户通过界面调用还是直接调用 HTTP 接口，服务端都会重新检查；数据库层的 CHECK、外键、触发器与存储过程是最后一道防线。')
tab(['操作', '前置条件', '失败处理与错误码'], [
    ['发起批次', '负责人身份；无未结束批次；DRAFT；作者名单非空；已填论文快照；批内至少含 CODE、RAW_DATA、CONFIG、LOG、RESULT 类型及论文稿件版本；至少 1 个已结束且参数/硬件/软件环境完整的实验运行（其引用的代码/数据等版本类型正确）', 'E4001 名单为空；E4002 材料/实验条件不足或状态冲突；E4004 版本类型不符。并发第二个活跃批次由唯一键拒绝'],
    ['作者确认', '当前人在该批次 batch_author 名单内；批次 PENDING_AUTHORS；只能确认本人', '非名单人员 E4003；状态不符 E4118/E4119（触发器）或 E4002；重复确认保持幂等且不新增历史；全部确认后批次变 AUTHORS_CONFIRMED'],
    ['撤回本人确认 / 提出异议', '当前人在名单内且当前状态 CONFIRMED；批次 PENDING_AUTHORS 或 AUTHORS_CONFIRMED；须记录意见/理由', '非本人或非名单 E4003；状态不符 E4002/触发器错误；AUTHORS_CONFIRMED 下撤回会把批次退回 PENDING_AUTHORS；异议使本轮 OBJECTION 结束'],
    ['提交送审', '负责人；批次 AUTHORS_CONFIRMED；作者名单非空且全部 CONFIRMED；尚无送审单', 'E4001 有未确认作者（含空名单）；E4002 状态不允许；E4003 非负责人；存储过程在事务内再次校验，失败不生成送审单'],
    ['管理员受理', '同所管理员；批次 PENDING_REVIEW；送审单 SUBMITTED', 'E4002 状态不允许；E4003 无权限；不能从未送审状态直接受理或审核'],
    ['审核通过 / 退回', '同所管理员；批次 IN_REVIEW；退回必须填写 comment', 'E4000 退回缺少意见；E4002 状态冲突；通过 → ARCHIVED，退回 → REJECTED，并写审核结论'],
    ['管理员发送提醒', '同所管理员；批次处于 PENDING_AUTHORS（提醒未确认作者）或 AUTHORS_CONFIRMED（提醒负责人提交）', '非本所管理员 E4003；其他状态 E4002；无收件人 E4002；仅写 operation_log，不改变状态、不代替作者确认或负责人提交'],
    ['负责人整体撤回', '负责人；批次 PENDING_AUTHORS、AUTHORS_CONFIRMED 或 PENDING_REVIEW', 'E4002：IN_REVIEW 及终态不可撤回；终止后不可再受理'],
    ['修改冻结内容或本轮材料', '当前批次未结束（存在活跃批次）时不得修改论文信息/作者名单；材料只能上传新版本', 'E4002 活跃批次冻结；新版本不会自动进入当前批次（B2）；变更须新建批次重新确认'],
    ['申请版本访问', 'DATA_USER；论文可见；目标版本 RESTRICTED；同一申请人同一版本申请幂等', '公开版本 E4201；跨项目/不可见 E4003；重复申请返回同一请求'],
    ['审批访问申请', '同所管理员；申请 PENDING；拒绝必须填写意见', 'E4002 状态不允许；E4003 无权审批；批准时写入 approval 并生成与申请同版本、同人员的授权（E4202–E4204）'],
    ['下载材料', '有效账号；论文可见；PUBLIC 版本可下载；RESTRICTED 版本需负责人/同所管理员或有效 access_grant', 'E4003 跨项目/无权；E4005 授权撤销、过期或版本不匹配；下载接口现场检查并记录']
], [2.5, 7.0, 6.0], '表 2-5  关键操作前置条件与失败处理', size=8.2)
p(doc, '服务端检查分为三层：路由层做身份认证与参数校验；service/access 层判断角色、同所关系、论文关系、作者名单与前置状态；数据库层由唯一约束、复合外键、CHECK 与触发器兜底硬约束。错误分为可读的 HTTP 状态与业务错误码，前端展示“错误码 + 原因 + 下一步动作”，不向用户暴露 SQL 细节。')

# ============================================================ 3 概念结构设计
h(doc, '3  概念结构设计', 1, page_break=True)
h(doc, '3.1  建模方法与核心联系', 2)
p(doc, '概念模型使用 Chen 记号：矩形表示实体，菱形表示联系，椭圆表示属性，主键属性带下划线，联系上的基数标为 1、N、M。为了让概念图易读，4 张局部 E-R 图只画出关键实体、联系与主属性；完整属性、约束与外键见第 4 章和数据字典。E-R 图与后续 DDL、关系模式使用同一份权威模型 build/spec_model.py 生成，避免文档与脚本漂移。')
tab(['联系', '基数', '落地方式'], [
    ['研究所—人员', '1:N', 'person.institute_id；同一研究所内 staff_no 唯一'],
    ['人员—账号', '1:1', 'account.person_id 唯一；账号绑定一个人员'],
    ['人员—角色', 'M:N（可多次授予）', 'person_role；active_role 生成列 + 唯一键保证同一角色只有一条有效授予'],
    ['人员—论文（负责）', '1:N', 'paper.owner_person_id'],
    ['人员—论文（署名）', 'M:N（带作者顺序等属性）', 'paper_author；论文内人员不重复、顺序不重复'],
    ['人员—论文（授权维护）', 'M:N（带 scope/撤销时间）', 'paper_maintainer；scope 为 MATERIAL/EXPERIMENT/ALL'],
    ['论文—科研材料', '1:N', 'material.paper_id'],
    ['科研材料—材料版本', '1:N', 'material_version；新版本追加，旧版本保留'],
    ['论文—汇交批次', '1:N（同时最多 1 个未结束）', 'submission_batch；active_paper_id 生成列 + 唯一约束'],
    ['批次—作者名单', '1:N', 'batch_author，作为批次作者快照'],
    ['批次—作者确认', '1:N（每人最多一条当前有效）', 'author_confirmation，主键 (batch_id, person_id)；操作历史进 confirmation_history'],
    ['批次—送审单', '1:0..1', 'submission，uk_submission_batch_id；送审与审核结论合并'],
    ['论文—实验运行', '1:N 经 experiment', 'experiment.paper_id；experiment_run 归属实验'],
    ['材料版本—实验运行', 'M:N（代码/数据/日志三种角色）', 'experiment_run.code_version_id、data_version_id、log_version_id'],
    ['材料版本—共享申请/授权', '1:N', 'access_request.version_id；access_grant.version_id；一份申请最多一份授权'],
    ['业务对象—操作日志', '1:N（多态引用）', 'operation_log(target_type, target_id)，不设对象外键以支持跨类审计']
], [3.3, 3.0, 9.2], '表 3-1  核心联系、基数与落地方式', size=8.6)
p(doc, '这个模型中故意没有“项目成员表”：PROJECT 的成员按负责人、当前作者与有效维护成员推导；也没有“最新版本指针”，批次、实验运行和结果都必须显式引用具体版本。access_request 与 access_grant 分开，申请通过并不等于已经授权，真正的可下载权限只由 access_grant 承载。')

h(doc, '3.2  组织与权限局部 E-R 图', 2)
p(doc, '组织域包含研究所、人员、账号、角色与人员角色。人员与账号是 1:1 绑定，角色授予是可撤销的关系（person_role），历史授予保留 revoked_at；研究所负责人对人员的外键设为可空，避免 institute 与 person 之间形成必须先插入其一的非空循环依赖。')
fig('figures/er/er-concept-1-org.png', 13.8, '图 3-1  组织与权限局部 E-R 图')

h(doc, '3.3  论文与科研材料局部 E-R 图', 2)
p(doc, '论文域的核心是 paper、paper_author、paper_maintainer、material 与 material_version。论文和人员的“署名”联系带作者顺序、是否通讯、单位、作者类型等属性；material 表示稳定的材料目录，material_version 表示只追加的版本。此图不包含“最新版本”属性，后续批次、实验运行和结果通过外键直接选择版本，防止误用最新版。')
fig('figures/er/er-concept-2-paper.png', 15.0, '图 3-2  论文与科研材料局部 E-R 图')

h(doc, '3.4  汇交批次与作者确认局部 E-R 图', 2)
p(doc, '批次域是模型的核心：一个批次有论文快照、作者名单、材料清单、实验快照、确认记录与确认历史，至多一个送审单。batch_author 使用 (batch_id, person_id) 复合主键，author_confirmation 与 confirmation_history 用同一组列的复合外键指向它，从结构上杜绝“不是本批次名单作者却能生成确认记录”。作者确认只保存当前有效状态，未确认用“没有记录”表示；每一步动作都进入确认历史。')
fig('figures/er/er-concept-3-batch.png', 14.0, '图 3-3  汇交批次与作者确认局部 E-R 图')

h(doc, '3.5  实验追溯局部 E-R 图', 2)
p(doc, '实验域由 experiment、experiment_run、experiment_result 三张实体表构成。运行直接引用实际使用的代码、数据与日志版本；结果文件是材料版本，experiment_result 把结果版本关联到运行并记录指标摘要、图号与结论。由此既可以从运行看用了哪些版本，也可以从结果文件反查具体运行与版本。')
fig('figures/er/er-concept-4-exp.png', 15.0, '图 3-4  实验追溯局部 E-R 图')

h(doc, '3.6  总体关系图', 2, page_break=True)
p(doc, '在局部 E-R 图基础上按“实体—属性”转换为关系模式，并用外键表示联系，得到 24 张基表的总体关系图。图中按组织权限、论文材料、批次确认、送审、实验追溯、共享审计六组分块；蓝色标题是表名，PK 标主键，FK 标外键，箭头表示外键引用方向。总体图用于检查跨模块联系，逐表关系模式与字段属性见第 4 章。')
fig('figures/er-relational.png', 13.2, '图 3-5  总体关系图（24 张基表）')

h(doc, '3.7  关键设计取舍', 2)
bullet(doc, '**确认状态不设 PENDING 行**：author_confirmation 只在作者动作后出现一行，当前有效状态每批次每人一条；视图用 COALESCE(ac.status, PENDING) 推导未确认人数。这样“已确认/未确认/异议”可以同时由当前表和视图计算，且不会产生“多条当前记录”。')
bullet(doc, '**快照冗余**：batch_paper_snapshot、batch_material、batch_experiment、batch_author 冗余保存当时的展示值，目的是让旧批次可独立回查，不随后续主表变化而改变；冗余字段在冻结后不再允许修改（P1 触发器）。')
bullet(doc, '**一个未结束批次用生成列唯一约束实现**：active_paper_id 对未结束状态取 paper_id，对终态取 NULL；MySQL 唯一索引允许多个 NULL，因此同一论文可以有多个终态批次，但至多一个未结束批次。')
bullet(doc, '**授权与申请分离、版本级绑定**：access_request 负责流程记录，access_grant 负责可下载权限；审批通过只生成与申请相同版本、相同申请人的授权。授权不因新增材料版本而自动扩大。')
bullet(doc, '**不建立“最新版本”指针**：所有版本引用都显式指向 material_version；这使“实验实际使用哪一版”“确认冻结了哪一版”可以精确回查，代价是查询需要多跳关联。')
bullet(doc, '**审计多态引用**：operation_log 的 target_type/target_id 可覆盖论文、批次、材料版本、送审单等不同对象，因此不对 target 建立外键；操作者账号与人员仍用外键约束，日志只追加。')

# ============================================================ 4 逻辑结构
h(doc, '4  逻辑结构设计与物理设计', 1, page_break=True)
h(doc, '4.1  关系模式分组与表示约定', 2)
p(doc, '按照 E-R 图的转换规则，24 个实体/联系被转换为 24 张基表。转换遵循如下约定：1:N 联系在 N 端加外键；M:N 联系独立成表并携带联系属性；多值联系（如作者与批次、申请与版本）设唯一约束防重复；所有业务主键使用无符号自增 BIGINT（联合主键除外），不依赖业务字段做主键。表按六个业务域组织，便于服务、脚本和手工检查的对应。')
tab(['组', '业务域', '表数', '包含的表'], [
    ['A', '组织与权限', '5', 'institute、person、account、role、person_role'],
    ['B', '论文与科研材料', '5', 'paper、paper_author、paper_maintainer、material、material_version'],
    ['C', '汇交批次与作者确认', '7', 'submission_batch、batch_paper_snapshot、batch_author、batch_material、batch_experiment、author_confirmation、confirmation_history'],
    ['D', '送审与审核', '1', 'submission'],
    ['E', '实验追溯', '3', 'experiment、experiment_run、experiment_result'],
    ['F', '共享授权与审计', '3', 'access_request、access_grant、operation_log']
], [0.9, 2.9, 1.0, 10.7], '表 4-1  基表分组与表清单', size=8.4)

p(doc, '下面按组列出 24 个关系模式。表名加粗并置于包名之前，属性用逗号分隔：主键加下划线，外键标蓝色，生成列标 [G]；每张表下方一行给出主键、外键/复合外键、唯一约束、CHECK 与二级索引的数量。完整字段类型、可空性、默认值与 CHECK 表达式见 docs/03-数据字典.xlsx。')
for _t in M.TABLES:
    schema_line(_t)

h(doc, '4.3  数据字典摘要', 2)
p(doc, '24 张基表共 205 个字段，其中 139 个 NOT NULL、21 个唯一约束、28 条 CHECK、53 个外键全部为 ON DELETE RESTRICT / ON UPDATE RESTRICT，另有 2 个生成列。下表先给出每张表的规模与主键/外键概要，再抽取最关键的语义字段说明。')
def _fk_total(t):
    return len(t['fk']) + sum(1 for cfk in M.COMPOSITE_FK if cfk['table'] == t['name'])
_rows = []
for _t in M.TABLES:
    _pks = pk_cols(_t)
    _rows.append([_t['name'], _t['cn'], str(len(_t['cols'])),
                  ', '.join(_pks) if _pks else '—', str(_fk_total(_t)),
                  str(len(_t.get('uq', []))), str(len(_t.get('ck', [])))])
tab(['表名', '中文名', '字段数', '主键', '外键', '唯一', 'CHECK'], _rows,
    [3.3, 3.0, 1.2, 3.0, 1.3, 1.2, 2.5], '表 4-2  24 张基表的规模与主键/约束概要', size=7.8)

tab(['表.字段', '类型与约束', '语义与设计说明'], [
    ['material_version.material_id + version_no', 'INT UNSIGNED；联合唯一', '同一材料版本号唯一；版本只追加，业务不使用 UPDATE 覆盖'],
    ['material_version.storage_key', 'VARCHAR(300) NOT NULL；唯一', '指向本地文件系统的相对存储标识，数据库保存元数据而不保存文件内容'],
    ['material_version.sha256', 'CHAR(64) NOT NULL', '上传时流式计算 SHA-256；下载前可用于完整性校验'],
    ['material_version.access_level', 'VARCHAR(20)；CHECK PUBLIC / RESTRICTED', '版本级访问级别，是下载权限判断的直接输入'],
    ['submission_batch.status', 'VARCHAR(30)；CHECK 九态', '批次状态，只允许状态机中定义的迁移'],
    ['submission_batch.active_paper_id', 'BIGINT UNSIGNED；生成列', '未结束状态取 paper_id，终态为 NULL；与唯一键共同保证至多一个未结束批次'],
    ['submission_batch.closed_at / close_reason', 'DATETIME / VARCHAR(200)', '终态关闭时间与原因；P0 触发器强制终态必须填写'],
    ['batch_author (batch_id, person_id)', '复合主键；外键到批次、人员', '作者名单快照；顺序在批内唯一，确认记录以它为父'],
    ['author_confirmation (batch_id, person_id)', '复合主键；复合外键到 batch_author', '每批次每作者至多一条当前有效确认；复合外键锁定名单范围'],
    ['author_confirmation.status', 'VARCHAR(20)；CHECK CONFIRMED / WITHDRAWN / OBJECTION', '当前有效状态；无记录表示 PENDING，视图用 COALESCE 推导'],
    ['confirmation_history.action', 'VARCHAR(20)；CHECK CONFIRM / WITHDRAW / OBJECT', '每次确认动作追加一条，不覆盖也不删除'],
    ['submission.batch_id', 'BIGINT UNSIGNED NOT NULL；唯一', '一个批次至多一张送审单，防止重复受理/重复结论'],
    ['submission.status', 'VARCHAR(20)；CHECK SUBMITTED / ACCEPTED / DECIDED', '受理前为 SUBMITTED，审核结论写入 decision 后为 DECIDED'],
    ['submission.decision / comment / decided_at', 'VARCHAR / VARCHAR(500) / DATETIME，可空', 'APPROVE 或 REJECT；REJECT 必须有意见，写入后形成不可改的历史'],
    ['experiment_run.code_version_id / data_version_id / log_version_id', '外键到 material_version，可空', '记录本次实际使用的代码、原始数据与日志版本，不取“最新版本”'],
    ['experiment_run.param_text / hw_env / sw_env', 'TEXT / VARCHAR(300) / VARCHAR(300)', '运行参数与运行环境；批次发起确认前必须完整'],
    ['experiment_result (run_id, result_version_id)', '联合唯一；外键', '结果文件版本关联具体运行，支持从结果反查运行与输入版本'],
    ['access_request.version_id', 'BIGINT UNSIGNED NOT NULL；外键', '访问申请指向具体材料版本，而不是材料或论文整体'],
    ['access_grant.request_id / version_id / granted_person_id', 'request_id 唯一；外键', '授权来自审批通过的申请，版本与人员与申请保持一致'],
    ['access_grant.valid_to / revoked_at', 'DATETIME，可空', '有效期与撤销时间；下载时现场判定，过期或撤销即失效'],
    ['person_role.active_role', 'TINYINT；生成列', '同一人员同一角色只有一条 revoked_at IS NULL 的有效记录']
], [4.5, 4.6, 6.4], '表 4-3  关键字段语义摘要', size=7.8)

tab(['对象', '数量', '说明'], [
    ['主键', '24', '每张基表一个主键；其中 batch_author、author_confirmation 为复合主键'],
    ['外键', '53', '全部 ON DELETE/UPDATE RESTRICT；其中 2 组为复合外键（确认当前表与确认历史）'],
    ['唯一约束', '21', '单列或联合唯一；与主键共同保证不重复'],
    ['CHECK 约束', '28', '状态/枚举取值、范围、空值组合等'],
    ['NOT NULL 字段', '139', '参与业务判定的字段原则上非空'],
    ['生成列', '2', 'person_role.active_role、submission_batch.active_paper_id'],
    ['视图', '2', 'v_submission_overview、v_batch_confirmation_progress（第 5 章）'],
    ['存储过程', '1', 'sp_submit_batch_for_review（第 5 章）'],
    ['触发器', '32', '20 个 P0 规则触发器 + 9 个 P1 快照冻结触发器 + 3 个审计触发器']
], [2.4, 1.2, 11.9], '表 4-4  约束与数据库对象统计', size=8.4)

h(doc, '4.4  任务书点名完整性规则的落地', 2)
p(doc, '任务书对若干重复性与引用范围规则作了点名要求。下表逐条说明它们在数据库约束、触发器与服务层中的分工；“数据库约束优先、跨表判断由服务事务补齐、不可绕过写入再由触发器兜底”是整体原则。')
tab(['点名规则', '数据库层落地', '服务层与说明'], [
    ['同一论文作者不重复、作者顺序不重复', 'paper_author 的 UK(paper_id, person_id) 与 UK(paper_id, author_order)', '负责人维护名单时校验人员存在与排序；重复在插入时被唯一键拒绝'],
    ['同一论文批次序号唯一', 'submission_batch 的 UK(paper_id, batch_no)', '创建批次时取已有最大序号 + 1，并在唯一键冲突时转为业务错误'],
    ['同一材料版本号唯一', 'material_version 的 UK(material_id, version_no)', '上传新版本时读取最大版本号 + 1；material_version 不授予 UPDATE/DELETE 权限'],
    ['确认记录必须对应本批次名单作者', 'author_confirmation 主键 (batch_id, person_id) 与复合外键指向 batch_author；confirmation_history 同理', '确认/撤回/异议服务再次确认当前人是名单作者；触发器限制只有 PENDING_AUTHORS 可新增'],
    ['一个批次最多一份送审单', 'submission 的 UK(batch_id)', '存储过程在锁内检查是否已有 submission，重复直接 E4002'],
    ['同一论文同一时间只允许一个未结束批次', 'submission_batch.active_paper_id 生成列 + 唯一约束', '服务先检查活跃批次；并发插入由唯一约束兜底'],
    ['批次材料/审核/实验与论文范围一致', '批次材料、实验快照用外键引用具体版本/运行；P1 在非 DRAFT 后冻结；论文与版本的归属、材料类型由服务校验', '加入批次时校验版本属于同一论文和类型要求；跨表等值判断无法用单列外键表达'],
    ['实验引用的代码/数据/结果版本存在且类型正确', 'experiment_run、experiment_result 外键保证版本存在；material_version 与 experiment_result 的唯一约束防重复', '服务校验 CODE/RAW_DATA/LOG/RESULT 类型匹配（E4004）以及运行已结束'],
    ['快照与实验信息可重现', 'batch_paper_snapshot、batch_author、batch_material、batch_experiment 保存当时值；运行保存参数与软硬件环境', '发起确认前检查论文快照、材料类型、运行结束与参数/环境完整；之后 P1 冻结'],
    ['人员停用/作者调整/材料更新/审核重做不得破坏历史', '人员/账号只改状态不只删除；author_confirmation 只更新当前行并保留历史；终态批次不可返回', '改变名单或本轮材料必须新建批次；旧批次与确认不覆盖'],
    ['旧文件/实验/确认/审核记录不得覆盖或删除', 'material_version 仅 INSERT；confirmation_history/operation_log 禁 UPDATE/DELETE；归档批次快照冻结', '服务拒绝删除旧版本；下载读 storage_key 对应文件，不写回覆盖'],
    ['文件元数据、存储标识、权限入库，大文件在文件系统', 'material_version 保存 file_name、format、size、storage_key、sha256、access_level；storage_key 唯一', '上传写入 storage/uploads；下载接口检查路径越界与版本级权限']
], [4.6, 5.8, 5.1], '表 4-5  点名完整性规则与职责划分', size=7.8)

h(doc, '4.5  规范化与受控冗余', 2)
p(doc, '业务主表按第三范式设计：字段保持原子性，不在一个字段中保存多值；M:N 联系（如论文—作者、批次—作者、材料—版本）单独成表；非主属性不依赖于其他非主属性。account 的 login_name 与 person_id、paper_author 的 (paper_id, person_id)/(paper_id, author_order) 等候选键由唯一约束体现。本设计中没有为了查询方便而把作者姓名、确认人数、当前状态等易变值冗余进主表；这类值由视图或聚合查询计算，避免更新异常。')
p(doc, '另一方面，汇交历史要求“旧批次可回查”，因此 batch_* 快照表与 confirmation_history 属于有意冗余：它们复制了当时的标题、作者、材料类型/版本号以及每一步动作。这些冗余不是通常意义上的“可同步副本”，而是冻结的历史记录，正确性由触发器和权限保证；它们只允许在 DRAFT 阶段建立，之后不可改。这样的取舍提升了历史可审计性，代价是存储略增和需要防止误更新。')
tab(['对象', '规范化/冗余处理', '维护方式与理由'], [
    ['组织与论文主表（A/B 组）', '3NF/BCNF；M:N 关系独立成表', '人员/账号 1:1、人员/角色 M:N、论文/作者 M:N 分别在联系表中表达候选键'],
    ['材料与版本', 'material 保存逻辑对象，material_version 保存版本事实', '避免“更新即覆盖”；版本号在材料内唯一，版本行只追加'],
    ['批次快照（batch_paper_snapshot、batch_author、batch_material、batch_experiment）', '受控反规范化：复制当时的展示值', '只能由 DRAFT 写入；P1 触发器冻结，旧批次回查不依赖当前主表'],
    ['确认当前与历史', 'author_confirmation 只保存当前有效状态；confirmation_history 追加保存动作', '当前状态用于进度统计，历史用于审计；两者分工避免在一条记录上反复覆盖旧结论'],
    ['submission', '送审与审核结论 1:1 合表', '一批次一单减少连接；状态和 decision 对应送审阶段，审核历史通过 conclusion 与 operation_log 追溯'],
    ['operation_log', 'target_type/target_id 多态引用；detail 为 JSON', '审计对象跨多种表，不适合加单一外键；JSON 仅作变更摘要，关键查询字段仍独立'],
    ['派生标识（active_role、active_paper_id）', '用生成列而非手工维护冗余', '值始终由当前行计算，唯一约束据此生效，不会出现“标志与状态不一致”']
], [4.6, 4.4, 6.5], '表 4-6  规范化与受控冗余的处理', size=8.0)

h(doc, '4.6  索引设计与执行计划', 2)
p(doc, '索引围绕题目点名的四类访问路径设计：论文列表/负责人筛选、作者待办、批次进度看板、实验结果反向追溯；同时覆盖确认外键、下载授权与审计查询。InnoDB 会为主键与唯一约束建立索引，外键列也都有对应索引。下面的索引均为 sql/01-schema.sql 中的实际名称，不采用阶段文档中可能出现的旧名。')
tab(['索引', '表', '列', '作用'], [
    ['uk_submission_batch_active_paper_id', 'submission_batch', 'active_paper_id（唯一）', '一论文至多一个未结束批次；快速定位当前活跃批次'],
    ['uk_submission_batch_paper_id_batch_no', 'submission_batch', 'paper_id, batch_no（唯一）', '按论文回查全部历史批次与批次序号唯一性'],
    ['idx_submission_batch_status', 'submission_batch', 'status', '审核看板、状态筛选'],
    ['idx_batch_author_person_id', 'batch_author', 'person_id', '作者待办（EXPLAIN 1）'],
    ['uk_batch_author_batch_id_author_order', 'batch_author', 'batch_id, author_order（唯一）', '批次内作者顺序与名单快照唯一性'],
    ['idx_paper_author_person_id', 'paper_author', 'person_id', '按作者查询参与论文'],
    ['idx_paper_institute_id_owner_person_id', 'paper', 'institute_id, owner_person_id', '按研究所/负责人筛选论文'],
    ['idx_material_version_material_id_access_level', 'material_version', 'material_id, access_level', '按材料与访问级别查看版本'],
    ['idx_material_version_sha256', 'material_version', 'sha256', '文件完整性、同内容检索'],
    ['idx_experiment_run_code_version_id；idx_experiment_run_data_version_id', 'experiment_run', 'code_version_id / data_version_id', '从代码或数据版本反查使用它的运行'],
    ['idx_experiment_result_result_version_id', 'experiment_result', 'result_version_id', 'Q3 反向追溯的起点（EXPLAIN 2）'],
    ['idx_access_grant_version_id', 'access_grant', 'version_id', '按版本查看授权'],
    ['idx_access_grant_granted_person_id', 'access_grant', 'granted_person_id', '下载时按人员查找有效授权'],
    ['idx_operation_log_target_type_target_id；idx_operation_log_created_at', 'operation_log', 'target_type,target_id / created_at', '按业务对象或时间查看审计']
], [5.3, 2.1, 3.2, 4.9], '表 4-7  关键索引及用途', size=7.6)

p(doc, 'EXPLAIN 在演示数据上对两条代表查询进行验证，关注的是访问路径与索引，而不是小数据量下的毫秒级耗时。作者待办从 batch_author 的 person_id 索引出发，按批次主键回表后按论文主键取标题；结果反向追溯从 experiment_result 的 result_version_id 索引出发，按主键连接运行并取代码/数据版本。实际日志中的 type/key 列如下。')
tab(['查询', '表', 'type', 'key', '解释'], [
    ['Q5 作者待办（EXPLAIN 1）', 'batch_author ba', 'ref', 'idx_batch_author_person_id', '按当前人员过滤名单行'],
    ['Q5 作者待办（EXPLAIN 1）', 'submission_batch b', 'eq_ref', 'PRIMARY', '用 ba.batch_id 主键回表取批次'],
    ['Q5 作者待办（EXPLAIN 1）', 'paper p', 'eq_ref', 'PRIMARY', '用 b.paper_id 主键取论文标题'],
    ['Q3 结果反向追溯（EXPLAIN 2）', 'experiment_result er', 'ref', 'idx_experiment_result_result_version_id', '按结果版本过滤'],
    ['Q3 结果反向追溯（EXPLAIN 2）', 'experiment_run run', 'eq_ref', 'PRIMARY', '按 run_id 主键连接运行'],
    ['Q3 结果反向追溯（EXPLAIN 2）', 'material_version cv', 'eq_ref', 'PRIMARY', '按 code_version_id 取代码版本'],
    ['Q3 结果反向追溯（EXPLAIN 2）', 'material_version dv', 'eq_ref', 'PRIMARY', '按 data_version_id 取数据版本']
], [2.9, 3.2, 1.3, 5.0, 3.1], '表 4-8  两条代表查询的实际执行计划路径', size=7.8)
p(doc, '日志中的实际输出为：作者待办 ba(REF(idx_batch_author_person_id)) → b(EQ_REF(PRIMARY)) → p(EQ_REF(PRIMARY))；反向追溯 er(REF(idx_experiment_result_result_version_id)) → run(EQ_REF(PRIMARY)) → cv(EQ_REF(PRIMARY)) → dv(EQ_REF(PRIMARY))。演示数据每表行数少，优化器选择的行数估计为 1，但这不影响对访问路径的解释；如果数据量增大，Q3 还可以按已有外键索引从运行/版本方向扩展，而 Q5 直接服务于作者工作台。')

h(doc, '4.7  物理存储与安全性', 2)
p(doc, '数据库使用 MySQL 8.0 与 InnoDB，字符集 utf8mb4、排序规则 utf8mb4_0900_ai_ci。状态值使用 VARCHAR + CHECK 而不是 MySQL ENUM，便于脚本、迁移与错误提示保持一致；主键为 BIGINT UNSIGNED，版本号/序号用 INT，金额/大小用大整数，时间使用 DATETIME（应用连接设置 dateStrings 避免时区歧义）。SHA-256 固定 CHAR(64)，文件内容不进入 BLOB，数据库只保存元数据与存储标识。')
p(doc, '文件保存在 storage/uploads（可通过 SRHD_STORAGE_DIR / SRHD_UPLOAD_DIR 配置），文件名带时间戳和随机串，不以用户输入路径直接落盘。material_version.storage_key 唯一，下载时先由业务层检查版本级权限，再通过 path.resolve 校验目标仍在 storageRoot 下且确实是文件，最后交给浏览器下载。上传失败会清理已写入的临时文件；新版本缺少修改说明或文件为空时在服务层拒绝。')
p(doc, '权限上，应用使用 srhd_app 账号，数据库迁移与测试使用独立的管理账号；应用账号对 historical/audit 表只读或仅追加，对 material_version 不具备 UPDATE/DELETE 权限，存储过程通过 EXECUTE 授权调用（详见 5.6）。所有跨表写入尽量置于事务边界内；多数流程沿用 InnoDB 默认隔离级别，需要读取刚提交数据的场景可显式使用 READ COMMITTED。')
p(doc, '需要说明的边界是：MySQL 的 CHECK 能表达单行取值与简单列间条件，无法表达“批次材料版本必须属于同一论文”“运行所用版本类型必须为 CODE”这类跨行语义。本设计用复合外键、唯一键、触发器与服务事务的组合处理，报告与答辩时也按这个层次说明，不把跨表规则误称为某一条外键。')

# ============================================================ 5 数据库编程
h(doc, '5  数据库编程与数据访问', 1, page_break=True)
p(doc, '任务书要求的基础数据库编程包括汇交总览视图、三类必查查询、一个承担实际业务的存储过程、关键变更审计触发器、索引执行计划以及事务与并发说明。这些对象都落在可单独提交的 SQL 脚本中，应用只通过约定的服务和存储过程调用，不在前端拼接写操作。本章按视图、查询、存储过程、触发器、权限、事务与脚本组织逐项说明。')

h(doc, '5.1  汇交总览与批次确认进度视图', 2)
p(doc, '视图以“当前未结束批次”为连接条件，不为历史批次重复展开论文，因此一篇论文在总览中至多一行；若论文尚无未结束批次，批次相关列显示 NULL。总览视图同时关联送审单，给出审核状态与最近更新时间；确认进度视图按批次聚合 author_total、confirmed_total、objection_total、pending_total，供看板和作者确认页使用。两个视图都不存储数据，每次查询按当前表实时计算。')
tab(['视图', '列', '用途与口径'], [
    ['v_submission_overview', 'paper_id、paper_title、institute_name、owner_name、batch_id、batch_no、batch_status、author_total、confirmed_total、objection_total、submission_status、review_decision、submitted_at、last_updated_at', '汇交总览：一张论文一行，展示当前批次、作者总数、已确认数、异议数、审核状态与最近更新时间；确认数由 batch_author 与 author_confirmation 的相关子查询得出'],
    ['v_batch_confirmation_progress', 'batch_id、paper_id、batch_no、batch_status、author_total、confirmed_total、objection_total、pending_total', '批次确认进度：以 batch_author 为名单基数 LEFT JOIN 当前确认；无记录表示 PENDING，objection_total 单列，pending_total 为未确认人数（包含当前仍为异议或已撤回的记录）']
], [3.1, 5.7, 6.7], '表 5-1  两个业务视图的列与口径', size=7.4)
p(doc, '总览视图的关键连接片段如下：通过左侧连接只取未结束状态集合内的批次，再左侧连接该批次的送审单；这样已归档、已拒绝或已撤回的历史批次不会侵占当前行。')
code(doc, """LEFT JOIN submission_batch b
       ON b.paper_id = p.paper_id
      AND b.status IN ('DRAFT','PENDING_AUTHORS','AUTHORS_CONFIRMED',
                       'PENDING_REVIEW','IN_REVIEW')
LEFT JOIN submission s ON s.batch_id = b.batch_id""")
p(doc, '批次确认视图的聚合定义如下（字段别名与脚本一致）。COALESCE 把没有 author_confirmation 行的作者视为 PENDING，因此不依赖预插入占位记录；pending_total 用名单总数减去已确认数得到，objection_total 单独统计，便于看板同时显示“未确认人数”和“异议人数”。')
code(doc, """SELECT b.batch_id, b.paper_id, b.batch_no, b.status AS batch_status,
       COUNT(*) AS author_total,
       SUM(CASE WHEN COALESCE(ac.status,'PENDING') = 'CONFIRMED' THEN 1 ELSE 0 END) AS confirmed_total,
       SUM(CASE WHEN COALESCE(ac.status,'PENDING') = 'OBJECTION' THEN 1 ELSE 0 END) AS objection_total,
       COUNT(*) - SUM(CASE WHEN COALESCE(ac.status,'PENDING') = 'CONFIRMED' THEN 1 ELSE 0 END) AS pending_total
  FROM submission_batch b
  JOIN batch_author ba ON ba.batch_id = b.batch_id
  LEFT JOIN author_confirmation ac
         ON ac.batch_id = ba.batch_id AND ac.person_id = ba.person_id
 GROUP BY b.batch_id, b.paper_id, b.batch_no, b.status""")

h(doc, '5.2  作者确认明细、未完成确认与实验结果回溯查询', 2)
p(doc, 'sql/02-query.sql 给出三类必查查询，并附带总览与作者待办两个辅助查询。Q1 用左连接补齐没有确认记录的作者，并用标量子查询统计历史动作次数；Q2 用 GROUP BY、HAVING 和 GROUP_CONCAT 形成研究所层面的未完成清单；Q3 从结果版本出发，多级连接运行、实验、论文以及代码/数据/日志版本，另用相关子查询列出包含该运行的批次。脚本以会话变量传参，未给变量时使用库中第一条记录作为演示默认值，便于重复执行。')
tab(['编号', '查询', '关键实现', '结果与用途'], [
    ['Q1', '作者确认明细', 'batch_author 为名单基数，LEFT JOIN author_confirmation；COALESCE(ac.status, PENDING) 作为当前状态；相关子查询 COUNT(*) 统计 confirmation_history 历史次数；按 author_order 排序', '逐作者输出当前状态、最近动作时间、意见与历史次数，支撑作者确认页和审计核对'],
    ['Q2', '研究所未完成确认论文', '联表 institute/person/paper/submission_batch/batch_author/author_confirmation；限定研究所和两种待确认状态；GROUP BY 后 HAVING SUM(CONFIRMED) < COUNT(*)；GROUP_CONCAT 生成未确认名单（无记录或异议，异议加标注）', '给出待确认人数与名单，供研究所管理员查看进度；pending_total 与 objection_total 可同时展示'],
    ['Q3', '实验结果反向追溯', 'experiment_result → experiment_run → experiment → paper；结果版本内连接，代码/数据/日志版本左连接；相关子查询通过 batch_experiment 找批次并拼出序号:状态；输出各版本 SHA-256', '由结果文件版本反查运行参数、软硬件环境、实际代码/数据/日志版本及其批次，不依赖“最新版本”'],
    ['Q4', '汇交总览视图示例', '从 v_submission_overview 按 batch_id 查询', '演示总览视图的调用方式和字段口径'],
    ['Q5', '作者待办', 'batch_author 按 person_id 过滤，JOIN 当前批次和论文，LEFT JOIN 本人确认；只取 PENDING_AUTHORS/AUTHORS_CONFIRMED；按批次更新时间倒序', '支撑作者工作台待办与索引分析']
], [0.8, 3.4, 7.4, 3.9], '表 5-2  查询脚本的分类与实现要点', size=7.3)
p(doc, '三类必查查询在写法上覆盖了任务书要求的三类判断：Q1 的确认状态存在性与历史次数使用 LEFT JOIN + 标量子查询，Q2 使用聚合与 HAVING，Q3 使用多级关联与相关子查询。完整 Q1–Q3 在当前演示数据上均有输出，查询脚本也随测试一起执行并记录；两条代表查询的执行计划及 EXPLAIN 证据已在 4.6 节给出。SQL 脚本头注明目标版本 MySQL 8.0.45。')

h(doc, '5.3  承担提交送审业务的存储过程', 2)
p(doc, '核心写业务放在 sql/03-proc.sql 的存储过程 sp_submit_batch_for_review 中，而不是由应用先查再改。它把资格检查、批次状态迁移和送审单写入放在一个事务里，并以批次行为第一把锁，用来协调提交、撤回确认与重复提交。输入、输出参数如表 5-3。')
tab(['方向', '参数名', '类型', '含义'], [
    ['IN', 'p_batch_id', 'BIGINT UNSIGNED', '待提交的批次 ID'],
    ['OUT', 'p_ok', 'TINYINT', '成功为 1，失败为 0'],
    ['OUT', 'p_code', 'VARCHAR(32)', '成功为 OK，失败为 E4001/E4002/E4003/E4091/E5000 等'],
    ['OUT', 'p_message', 'VARCHAR(255)', '中文提示，失败时说明未确认、状态冲突或事务失败原因'],
    ['OUT', 'p_submission_id', 'BIGINT UNSIGNED', '成功时新建送审单 ID；失败为 NULL']
], [0.9, 4.2, 4.1, 6.3], '表 5-3  sp_submit_batch_for_review 的参数', size=8.0)
p(doc, '过程的主要逻辑如下。开始时先为输出参数设定失败默认值，避免异常路径留下上一次调用的值。')
bullet(doc, '校验调用者：存在启用账号、人员在职，并以 person_role 中 revoked_at IS NULL 的有效 PAPER_OWNER 角色（且角色所属研究所与论文一致）确认操作者；不满足时返回 E4003。')
bullet(doc, '以 SELECT ... FOR UPDATE 锁定 submission_batch 的批次行；批次不存在返回 E4002，仍不是论文负责人返回 E4003。')
bullet(doc, '检查批次作者名单非空；读取名单总数与 author_confirmation 中 CONFIRMED 的数量。名单为空或未全员确认返回 E4001，并在消息中给出未确认人数。')
bullet(doc, '要求批次处于 AUTHORS_CONFIRMED 才能提交；PENDING_AUTHORS 未确认数不足时必定先被上一步拦截，若确认数已齐但状态未推进则返回 E4002。再检查该批次是否已有 submission，已有则 E4002。')
bullet(doc, '插入 submission（初始状态 SUBMITTED，记录提交人），随后把批次从 AUTHORS_CONFIRMED 更新为 PENDING_REVIEW。更新影响行数必须为 1，否则返回 E4091。')
bullet(doc, '成功时 COMMIT，输出 p_ok=1、p_code=OK、p_message=提交送审成功、p_submission_id；任何 SQL 异常由 EXIT HANDLER 回滚并输出错误，锁等待/死锁（SQLSTATE 40001 或 MySQL 1205）单独输出 E4091。')
p(doc, '过程自行执行 START TRANSACTION/COMMIT，调用方不得在外层再开事务；应用通过 withConnection 设置审计用的会话账号变量后，在同一连接上 CALL，并读取四个输出参数回填送审单 ID。')
code(doc, """SET @srhd_actor_account_id = <当前登录账号的 account_id>;
CALL sp_submit_batch_for_review(<batch_id>, @ok, @code, @message, @sid);
SELECT @ok AS ok, @code AS code, @message AS message, @sid AS submission_id;""")
tab(['返回码', '触发场景', '数据库处理'], [
    ['OK/1', '校验通过，送审单创建成功，批次进入 PENDING_REVIEW', '提交并写入送审单 ID'],
    ['E4001', '作者名单为空；确认人数少于名单人数（PENDING_AUTHORS 或数据异常）', '回滚，不产生送审单'],
    ['E4002', '批次不存在；批次状态不是 AUTHORS_CONFIRMED；该批次已有送审单', '回滚，不更新状态'],
    ['E4003', '非本论文有效负责人；账号/人员/角色不满足要求', '回滚，不暴露内部信息'],
    ['E4091', '并发热点冲突、锁等待超时或更新行数不符合预期', '回滚并提示稍后重试'],
    ['E5000', '其他 SQL 异常（如测试注入的触发器失败）', '捕获异常消息、回滚，保证批次与送审单一致']
], [1.2, 6.2, 8.1], '表 5-4  存储过程的失败处理', size=7.8)
p(doc, '提交与撤回确认的并发由锁顺序协调：撤回确认服务和存储过程都先锁同一 submission_batch 行，再读取/修改作者确认；提交过程拿到锁后才校验全部确认，撤回服务拿到锁后才检查批次状态。若撤回先完成，提交看到的确认数不足并返回 E4001；若提交先完成并提交，撤回看到批次已不是可撤回状态并返回 E4002。测试中的 E1、E2 分别重复验证了两种先后顺序。事务中途失败路径用临时 BEFORE INSERT 触发器注入 SIGNAL，验证未留下状态与送审单不一致（测试 F，见第 7 章）；错误日志中的 E5000 堆栈正是该预期注入的结果。')

h(doc, '5.4  触发器的防改删、冻结与审计', 2)
p(doc, '数据库共安装 32 个触发器：20 个 P0 业务规则触发器、9 个 P1 快照冻结触发器和 3 个补充审计触发器。P0 负责“不允许绕过规则改历史”以及确认/授权合法性；P1 保证批次离开 DRAFT 后，论文快照、批次材料、批次实验记录不可被增删改；审计触发器按任务书补齐材料新增版本、送审单创建和审核结论的 operation_log 记录。')
tab(['类别与触发器', '时机', '行为'], [
    ['仅追加：trg_confirmation_history_no_update、trg_confirmation_history_no_delete、trg_operation_log_no_update、trg_operation_log_no_delete、trg_author_confirmation_no_delete', 'BEFORE UPDATE/DELETE', '确认历史、操作日志禁止 UPDATE/DELETE（E4101/E4102）；当前确认行禁止 DELETE（E4103），只能通过状态更新保留动作'],
    ['确认规则：trg_author_confirmation_bi、trg_author_confirmation_bu、trg_author_confirmation_ai、trg_author_confirmation_au', 'BEFORE/AFTER INSERT/UPDATE', '新增确认只允许批次处于 PENDING_AUTHORS（E4118）；更新要求旧/新批次处于待确认状态且人员/批次等身份列不变（E4119）；AFTER 写 confirmation_history 与 operation_log，操作者取会话账号变量'],
    ['名单冻结：trg_batch_author_no_insert、trg_batch_author_no_update、trg_batch_author_no_delete', 'BEFORE INSERT/UPDATE/DELETE', '论文作者的批次名单只允许在 DRAFT 修改（E4116/E4117/E4105）；已有确认/历史时拒绝删除（E4106）'],
    ['批次生命周期：trg_submission_batch_no_delete、trg_submission_batch_terminal_reason_bi、trg_submission_batch_terminal_reason_bu、trg_submission_batch_au', 'BEFORE DELETE/INSERT/UPDATE；AFTER UPDATE', '批次只有 DRAFT 且没有快照/名单/确认/送审等子行才可删（E4107–E4109）；WITHDRAWN/ARCHIVED 必须有 closed_at 和 close_reason（E4110）；状态变化写 operation_log'],
    ['访问控制：trg_access_request_restricted、trg_access_grant_approved、trg_access_request_update_guard、trg_access_grant_update_guard', 'BEFORE INSERT/UPDATE', '对 PUBLIC 版本提交受限申请被拒（E4201）；授权必须引用同版本、同申请人的已 APPROVED 申请（E4202–E4204）；申请与授权的身份/版本、申请人等关键列不可改（E4205/E4206）'],
    ['快照冻结（P1，9 个）：trg_batch_paper_snapshot_bi/bu/bd、trg_batch_material_bi/bu/bd、trg_batch_experiment_bi/bu/bd（全名见 sql/04-trigger-p1.sql）', 'BEFORE INSERT/UPDATE/DELETE', '论文快照、批次材料、批次实验仅在 DRAFT 批次可增删改，其余状态报 E4130–E4138；批次主键不可改'],
    ['补充审计（3 个）：trg_material_version_ai_audit、trg_submission_ai_audit、trg_submission_au_audit', 'AFTER INSERT/UPDATE', '材料新增版本写 MATERIAL_VERSION_CREATE；送审单写入写 SUBMISSION_CREATE；送审状态/结论/意见变化写 SUBMISSION_ACCEPT、SUBMISSION_APPROVE 或 SUBMISSION_REJECT；操作者优先取 @srhd_actor_account_id，缺失时回退业务字段']
], [5.0, 1.7, 8.8], '表 5-5  32 个触发器的作用', size=7.0)
p(doc, '任务书点名的三类审计事件均已覆盖：作者确认由 trg_author_confirmation_ai/au 写入确认历史与操作日志；材料新增版本由 trg_material_version_ai_audit 写入 MATERIAL_VERSION_CREATE；审核结论由 trg_submission_au_audit 写入 ACCEPT/APPROVE/REJECT。P0 另外审计批次状态变化，测试运行中可观察到 OPERATION LOG 里的 BATCH_STATUS、AUTHOR_CONFIRM、MATERIAL_VERSION_CREATE、SUBMISSION_CREATE、SUBMISSION_ACCEPT、SUBMISSION_APPROVE、SUBMISSION_REJECT 等动作。')
p(doc, '触发器统一使用 SQLSTATE 45000 与形如 E4101 的消息文本，mysql2 将其作为 ER_SIGNAL_EXCEPTION 返回，应用的 fromDbError 再把消息中的 E 编号转换为接口错误码；这样数据库规则不会以 500 原始异常暴露给用户。涉及触发器权限时，安装账号（root/管理账号）是 DEFINER，应用账号不需要 TRIGGER 权限；应用只需执行相应 DML 和调用存储过程。')

h(doc, '5.5  应用账号的数据库权限边界', 2)
p(doc, 'sql/06-permission.sql 创建应用账号 srhd_app 并先撤销 global/schema 级授权，再按 24 张基表逐表授予最小权限。应用账号没有 DDL、用户管理或 TRIGGER 权限；对历史类表只读，对版本表只能追加。表 5-6 是权限摘要。')
tab(['对象组', '授予的权限', '限制与理由'], [
    ['institute、person、account；role；person_role', '前三个：SELECT/INSERT/UPDATE；role：SELECT；person_role：SELECT/INSERT/UPDATE', '人员只停用不物理删除；角色只读，人员角色通过撤销时间保留变更历史'],
    ['paper、paper_maintainer、material；paper_author', '前三者：SELECT/INSERT/UPDATE；paper_author：SELECT/INSERT/UPDATE/DELETE', '论文主体与材料元数据可维护；论文作者名单在 DRAFT 允许调整，已冻结的批次名单由 batch_author 保存'],
    ['material_version', 'SELECT/INSERT', '不能 UPDATE/DELETE，保证旧版本内容与元数据不被覆盖；新增版本由应用追加'],
    ['submission_batch、batch_paper_snapshot、batch_material、batch_experiment、batch_author、author_confirmation、confirmation_history', 'submission_batch、batch_author：SELECT/INSERT/UPDATE/DELETE；三张快照/关联表：SELECT/INSERT/DELETE；author_confirmation：SELECT/INSERT/UPDATE；confirmation_history：SELECT', '批次及其 DRAFT 期间的快照由服务在事务中建立；批次/作者删除受 P0/P1 触发器限为 DRAFT；确认历史只由触发器追加'],
    ['submission', 'SELECT/INSERT/UPDATE', '送审单由存储过程插入并由审核服务更新；不允许删除'],
    ['experiment、experiment_run、experiment_result', 'experiment、experiment_run：SELECT/INSERT/UPDATE；experiment_result：SELECT/INSERT', '实验、运行可登记/更正；结果只追加，运行版本字段记录实际使用版本'],
    ['access_request、access_grant、operation_log', '申请/授权：SELECT/INSERT，且仅列级 UPDATE；operation_log：SELECT/INSERT', 'access_request 仅允许改 status、decided_by_person_id、decided_at、decision_note；access_grant 仅允许改 download_count、revoked_at；审计日志不可改删'],
    ['两个视图、存储过程', '视图 SELECT；过程 EXECUTE', '视图只读；提交送审只通过 sp_submit_batch_for_review 执行']
], [4.0, 4.7, 6.8], '表 5-6  应用账号的权限边界', size=7.3)
p(doc, '权限脚本还需要在存储过程之后执行，才能授予 EXECUTE；执行命令带 --force 是因为首次 REVOKE 可能没有可撤销的授权。应用连接后由 db.js 在每次业务连接时设置 @srhd_actor_account_id，触发器用它解析操作者；若直接手工执行 DML 而没有设置该变量，日志中的操作者可能为空，但不会阻断业务。PROJECT 公开范围的“项目成员”在交付版定义为论文负责人、当前 paper_author 中的作者，以及持有有效 MAINTAINER 角色且未被撤销的 paper_maintainer；这一定义已同步到 docs/00 和部署说明，避免把“作者身份”误当成管理权限。')

h(doc, '5.6  事务边界、隔离与并发控制', 2)
p(doc, '应用把需要一起成功或失败的写操作包在 withTransaction 中：连接后设置会话账号变量，开始事务，执行服务逻辑，成功提交，异常回滚并释放连接。批量提交走存储过程自己的事务；文件上传则先落盘、再在事务中写元数据，元数据失败时删除已上传文件。表 5-7 列出关键操作的边界与并发控制。')
tab(['操作', '事务边界与主要步骤', '并发/一致性控制'], [
    ['作者确认、撤回确认、提出异议', 'withTransaction：锁批次行 → 校验名单作者与批次状态 → 读取/写 author_confirmation → 更新批次（如 AUTHORS_CONFIRMED/PENDING_AUTHORS 或 OBJECTION）→ 提交；历史与日志由 AFTER 触发器写入', '批次行 FOR UPDATE 串行化同一批次；确认主键 (batch_id, person_id) 防重复当前状态；重复确认按幂等处理，历史不重复增长'],
    ['发起确认/开启批次', 'withTransaction：锁批次 → 校验负责人和 DRAFT → 检查快照、材料类型、实验运行与参数/环境 → 改为 PENDING_AUTHORS', 'active_paper_id 唯一约束保证同论文最多一个未结束批次；同时重复发起时串行失败'],
    ['提交送审', '存储过程内 START TRANSACTION：锁批次 → 校验作者全员确认与状态 → 写 submission → 改批次为 PENDING_REVIEW → COMMIT', '与撤回确认共享第一把锁；E1/E2 验证“先成功者生效”；submission.batch_id 唯一防重复送审'],
    ['受理与审核结论', 'withTransaction：锁批次 → 校验管理员与状态 → 受理改为 ACCEPTED/IN_REVIEW，或写 APPROVE/REJECT 并把批次改为 ARCHIVED/REJECTED', '批次锁防止重复受理/重复结论；submission 一批次一单；REJECT 必须有意见（服务校验）'],
    ['新增材料版本', '写文件到 uploadDir → 事务内锁 material、校验论文权限 → 计算 SHA-256、分配 version_no → 插入 material_version → 审计触发器写日志；失败清理文件', 'material_version 仅追加；版本号唯一；锁材料防止两个上传同时取到相同 max+1'],
    ['访问申请审批与授权', '服务在事务内校验审批人是本所管理员、申请状态 PENDING，再写决定和 access_grant；下载时在事务内检查 active grant 与版本级权限并累加 download_count', 'request 只能用列级 UPDATE 更新决定字段；授权引用同版本同申请人 APPROVED 申请；撤销/过期实时影响下载'],
    ['实验运行与结果登记', 'withTransaction：校验论文权限、版本存在且类型为 CODE/RAW_DATA/LOG/RESULT，登记 run；结果登记时关联 run', '引用版本而不是“最新版本”；实验与版本均保留历史；类型错误在服务层返回 E4004']
], [2.7, 7.2, 5.6], '表 5-7  关键操作的事务边界与并发控制', size=7.2)
p(doc, '在隔离级别上，业务默认使用 InnoDB 的可重复读；db.js 同时支持按需把某个事务设为 READ COMMITTED，避免长事务读到过旧快照。无论隔离级别如何，冲突操作都先竞争批次行的行锁，因此提交与撤回不会各自基于过时状态做决定。锁等待超时或死锁在存储过程中转换为 E4091，应用将其显示为可重试提示；唯一键冲突在创建批次、送审、确认等路径转换为对应的业务错误。测试中的并发夹具用一个临时的 MyISAM 标记表和 DO SLEEP(1) 触发器拉宽持锁窗口，使 E1/E2 的顺序可重复，而不是依赖偶然调度；夹具在 finally 中清理，具体做法见 tests/README 与第 7 章。')

h(doc, '5.7  脚本组织与可重复执行', 2)
p(doc, '数据库脚本按编号组织，执行顺序为：sql/01-schema.sql → sql/04-trigger.sql → sql/04-trigger-p1.sql → sql/04-trigger-audit.sql → sql/03-proc.sql → sql/05-test.sql → sql/06-permission.sql。01 负责建表、参考数据、视图与演示种子；04 系列触发器需要在过程之前存在（过程写入时可能触发审计）；03 创建存储过程；05 是测试夹具；06 在过程后授权。')
bullet(doc, 'sql/01-schema.sql：SET FOREIGN_KEY_CHECKS 区域按外键依赖顺序建表，删除旧对象、建表、插入 5 个角色与演示种子、创建两个视图；可在重置库上重复执行。')
bullet(doc, 'sql/04-trigger.sql、04-trigger-p1.sql、04-trigger-audit.sql：每个对象都先 DROP TRIGGER IF EXISTS，再 CREATE TRIGGER，重复安装不会累积对象；三部分计数分别为 20、9、3。')
bullet(doc, 'sql/03-proc.sql：DROP PROCEDURE IF EXISTS 后 CREATE PROCEDURE；05-test.sql 负责测试数据和可回滚的夹具；06-permission.sql 需要 --force 以保证首次 REVOKE 失败后继续授权。')
bullet(doc, 'sql/02-query.sql 是只读查询，可在 01 之后任意时刻执行；tests 会同时执行它和两条 EXPLAIN，检查查询能运行、Q1–Q3 有输出且代表查询走指定索引。')
p(doc, '应用侧在 package.json 中提供 npm run db:reset 完成上述重建与权限安装，npm run test 与 npm run test:sql 分别跑接口服务和数据库断言。SQL 测试的 33 项断言覆盖对象数量、外键 RESTRICT、确认/审计触发器、权限、存储过程、查询可执行性和执行计划；接口测试的 29 项断言覆盖种子、主流程与 A–G 异常/并发。验收日志保留在 tests/last-run-main.log 与 tests/last-run-sql.log。')

# ============================================================ 6 应用实现
h(doc, '6  应用设计与实现', 1, page_break=True)
h(doc, '6.1  总体架构与运行方式', 2)
p(doc, '应用采用“浏览器单页界面 + Express JSON 接口 + 服务层 + DAO + MySQL/本地文件系统”的分层结构。浏览器只加载 public 下的 HTML、CSS、JavaScript，不直接访问数据库；所有业务判断在 Node.js 服务端完成。Express 提供 /api 下的接口并静态托管前端，mysql2 连接 MySQL，上传文件写入本地存储目录，数据库保留元数据、存储标识、SHA-256 和权限字段。架构如图 6-1。')
fig('figures/arch-system.png', 15.0, '图 6-1  应用总体架构')
p(doc, '技术栈按任务书选型：Node.js 24、Express 4、MySQL 8.0 InnoDB、原生 HTML/CSS/JavaScript。运行依赖为 express、mysql2、bcryptjs、multer，安装版本分别为 4.22.3、3.27.0、3.0.3、2.5.0（package.json 使用相应的 4/3/3/2 主版本范围）；没有使用 ORM 或 Java 框架。数据库脚本（建表、视图、查询、存储过程、触发器、权限）保持独立文件，应用只调用，不把 DDL 混入业务代码。')
p(doc, '服务入口为 app/server.js，执行 node app/server.js 后监听 SRHD_APP_PORT（默认 3000）。配置集中在 app/config.js，数据库默认连接本机 paper_submission 的 srhd_app 账号，连接池大小为 10；存储根目录为 storage，可在部署时用 SRHD_STORAGE_DIR、SRHD_UPLOAD_DIR 覆盖；单文件上传上限由 SRHD_MAX_UPLOAD_MB 控制（默认 20 MB）；会话时长由 SRHD_SESSION_HOURS 控制（默认 8 小时）。本地演示环境使用 3307 端口的独立 MySQL 实例，.env.example 给出变量名而不提交真实口令。')

h(doc, '6.2  模块划分', 2)
p(doc, '代码按启动、接口、服务、数据访问与前端分层，入口文件只做组装。认证、权限判定、错误转换是可复用模块，业务服务负责事务和状态机，DAO 只做参数化 SQL。主要模块如表 6-1。')
tab(['层次', '主要文件/目录', '职责'], [
    ['启动与配置', 'app/server.js、app/app.js、app/config.js', '读取环境变量、装配中间件与路由、设置静态目录和超时限制、启动监听'],
    ['HTTP 路由与错误', 'app/routes/index.js、app/errors.js、app/utils.js', '解析参数并调用服务；ah() 包装异步处理；AppError/fromDbError 统一错误结构和 E 编号映射；返回 JSON'],
    ['认证与会话', 'app/auth.js、app/services/auth.js', '账号密码校验（bcryptjs）、创建/销毁会话、TTL、Cookie、每次请求重新加载账号与人员状态'],
    ['权限判定', 'app/access.js', '同所判断、角色判断、负责人/作者/有效维护成员判断、论文可见范围、批次查看、版本级下载授权'],
    ['业务服务', 'app/services/auth.js、admin.js、papers.js、materials.js、experiments.js、batches.js、sharing.js、dashboard.js', '研究所与人员账号、论文与作者、材料上传与下载、实验登记与版本校验、批次状态机与确认、共享申请审批与授权、工作台汇总'],
    ['数据访问', 'app/dao/auth.js、admin.js、papers.js、materials.js、experiments.js、batches.js、sharing.js、dashboard.js、audit.js', '使用 mysql2 占位符的参数化查询、关联与聚合；连接由上层事务/连接上下文提供'],
    ['数据库连接', 'app/db.js', '连接池、withConnection/withTransaction、SET @srhd_actor_account_id、事务回滚与释放'],
    ['前端', 'public/index.html、public/app.js、public/styles.css', '原生单页 UI：哈希路由、状态渲染、表单提交、弹窗确认、错误/成功提示、角色相关导航'],
    ['脚本与测试', 'scripts/reset-db.js、scripts/seed-files.js、tests/run-tests.js、tests/run-sql-tests.js', '重建数据库与权限、准备演示文件、接口主流程与 A–G 验收、SQL 对象/权限/执行计划断言'],
    ['文件存储', 'storage/uploads', '保存上传的论文稿件、代码、数据、日志、结果、图表等物理文件；数据库保存 storage_key 引用']
], [2.0, 5.0, 8.5], '表 6-1  应用模块与职责', size=7.4)

h(doc, '6.3  认证、会话与权限', 2)
p(doc, '人员档案、账号与角色相互分离：person 保存身份与在职状态，account 保存登录名和口令散列，person_role 保存角色授予及撤销时间，角色本身只读。一个岗位可以有多条角色记录，角色变更不覆盖旧记录；作者身份来自批次名单/论文作者，不等于管理权限。登录时用登录名找到账号，以 bcryptjs 校验口令；成功后只把随机会话 ID 放入 HttpOnly 的 srhd_session Cookie，不把口令或散列写入响应。')
bullet(doc, '会话保存在 Node.js 进程内 Map 中，ID 由 crypto.randomBytes(32) 生成，TTL 默认 28,800 秒；Cookie 设置 HttpOnly 与 SameSite=Lax。服务重启后会话自然失效。')
bullet(doc, '每个受保护请求都执行 requireAuth，重新加载账号和人员并确认 account.status = ENABLED、person.status = ACTIVE；失效或停用返回 E4010 并清理 Cookie。停用账号会撤销其会话。')
bullet(doc, '权限判定由 app/access.js 完成，按同所、有效角色、论文负责人、作者、paper_maintainer 及其 MAINTAINER 角色、批次名单、访问授权逐项判断；资源权限由接口再次校验，不信任前端隐藏菜单。')
bullet(doc, '论文公开范围按 PUBLIC、INSTITUTE、PROJECT、PRIVATE 解释；PROJECT 对论文负责人、当前论文作者和有效维护成员开放，已通过 access_grant 获得版本授权的人员也可查看并下载对应版本。')
bullet(doc, '批次相关操作先校验操作者与批次的关系（负责人、名单作者或有效维护成员），再按状态允许的动作检查；管理员权限只在其所属研究所生效。外部作者仅能作为本人所属批次的名单作者确认，不会因 person_type 获得其他权限。')
p(doc, '这些检查与数据库层的权限、触发器和存储过程形成两层防护：应用层负责“此人能否做此动作”，数据库层负责“即使有人绕过接口也不能改写历史、越过版本授权或写入非法状态”。')

h(doc, '6.4  界面与功能', 2)
p(doc, '界面以原生单页形式实现，使用 location.hash 路由，详情页通过 #/papers/论文ID/页签 和 #/batches/批次ID 进入。任务书列出的登录与个人待办、研究所人员管理、论文及材料详情、作者确认、管理员审核、实验追溯、共享申请均可通过界面完成；部分界面按流程合并，例如作者确认动作放在批次详情中，管理员的访问申请审批放在共享访问页，工作台则汇总各类待办。docs/04 设计清单有 UI-00 至 UI-11 共 12 个编号，运行版补充 UI-12 人员与账号，实际编号共 13 个。')
tab(['编号', '界面', '入口', '主要能力'], [
    ['UI-00', '登录', '未登录时的登录页', '输入账号口令；演示账号一键填入登录名；显示登录错误；登录后加载角色和所属研究所'],
    ['UI-01', '我的待办（工作台）', '导航“工作台” #/overview', '统计待我确认、管理员提醒、待提交、待受理/审核、待审批访问；分块列出对应论文/批次/申请并提供跳转；管理员提醒显示提醒人、时间与消息；同时呈现可见论文的当前汇交进度'],
    ['UI-02', '论文与材料', '#/papers', '按关键字与批次状态筛选；按可见范围列论文、负责人、公开范围、当前批次和提交状态；进入详情或新建论文'],
    ['UI-03', '论文详情', '#/papers/:id/<页签>', '基本信息、作者名单、维护成员、材料版本、实验运行、批次记录六个页签；在材料页签上传新版本，在批次页签查看进度与历史'],
    ['UI-04', '批次详情', '#/batches/:id', '显示确认进度、未确认/异议人员、作者名单与当前确认状态、论文/材料/实验快照、确认历史和送审审核结论；按权限显示发起、提交、受理、通过/退回、撤回、删除按钮；管理员在可提醒状态看到发送提醒按钮'],
    ['UI-05', '作者确认', '批次详情中的本人确认区域', '名单作者逐人确认、撤回本人确认或提出异议；异议必须填写理由；负责人若在名单内同样需本人确认；非名单人员不显示入口且服务端拒绝'],
    ['UI-06', '管理员审核看板', '导航“审核看板” #/reviewboard', '管理员按批次状态筛选在办批次；显示已确认/作者总数、未确认与异议名单、送审状态；从表格进入批次详情执行受理与审核，并可对未确认作者或待提交负责人发送站内提醒'],
    ['UI-07', '实验追溯', '导航“实验追溯” #/experiments 及论文详情的实验页签', '登记实验目的/方案/指标与运行参数、软硬件环境；选择实际使用的代码/数据/日志版本；登记结果文件与结论；从运行结果回看所用版本'],
    ['UI-08', '数据共享', '导航“共享访问” #/sharing（我的部分）', '查看我申请的版本与有效授权；按版本查看公开/受限材料；填写理由申请受限版本；撤回待审批申请；下载已获准版本或 PUBLIC 版本'],
    ['UI-09', '申请审批', '#/sharing 中的研究所共享申请审批区；工作台待审批清单', '管理员查看本所待审批申请、审批意见与申请人/版本信息；批准时设置有效期（可留空）并创建版本授权；驳回必须填写意见'],
    ['UI-10', '归档查看', '导航“归档查看” #/archive；批次记录中的 ARCHIVED 行', '展示已归档批次及当时的论文快照、作者名单、材料版本、确认与审核记录；只读，不能返回或修改'],
    ['UI-11', '操作审计', '导航“操作审计” #/audit（仅管理员）', '按动作和目标类型筛选 operation_log；显示时间、操作者、动作、对象与 JSON 摘要；数据库侧日志不可改删'],
    ['UI-12', '人员与账号', '导航“人员与账号” #/admin（仅管理员）', '维护研究所信息；新增/编辑人员档案、办理离所与恢复在职；开通/停用账号、重置口令；授予/撤销角色；查看人员历史与角色变更记录']
], [0.9, 2.7, 3.8, 8.1], '表 6-2  界面清单与操作入口', size=7.0)
p(doc, '导航将界面分成“业务”（工作台、论文与材料、实验追溯、共享访问）和“管理与追溯”（归档查看，以及仅管理员可见的审核看板、人员与账号、操作审计）。详情页不新增导航项，批次详情也会把批次所属论文作为上下文显示。角色不同看到的是不同的按钮和入口，但这只是可用性优化，不能替代后端权限检查。')
p(doc, '管理员提醒是课程要求的“正式提交前管理员可查看进度和发送提醒”的落地方式：在批次详情与审核看板中，管理员只能对 PENDING_AUTHORS 的未确认作者或 AUTHORS_CONFIRMED 的负责人发送提示；每次提醒写一条 operation_log（action=BATCH_REMIND，detail 含批次、类型、收件人 ID/姓名与消息），不新增表、不改变状态、不产生确认或送审记录。作者工作台只展示当前仍有资格处理的提醒：已确认者不再看到确认提醒，负责人完成提交后提交提醒自动消失，旧提醒的日志仍保留在批次详情和审计页。')

h(doc, '6.5  文件上传、下载与版本级授权', 2)
p(doc, '材料上传由 multer 接收 multipart 文件，保存到 uploadDir；文件名用时间戳、随机字节和原扩展名组合，避免与用户输入路径绑定。服务先校验论文权限、文件类型与大小，再计算 SHA-256 并写入磁盘，随后在事务中插入 material 或新的 material_version 行；新版本必须提供修改说明，版本号在同一材料内取最大值 + 1，绝不复用旧版本行。上传失败（包括数据库触发器报错）会删除已落盘文件，避免出现“有文件无记录”。')
p(doc, '材料版本保存 material_id、version_no、file_name、file_format、file_size、storage_key、sha256、uploader_person_id、uploaded_at、change_note 与 access_level；数据库不保存文件内容。下载只通过 GET /api/versions/:id/download 提供：接口先校验论文可见范围与版本级条件，再以 path.resolve 确认 storage_key 位于 storageRoot 之内且确实是文件，最后输出文件；不提供可以直接遍历 storage 的静态 URL。下载依赖业务层与事务，而不是浏览器端隐藏按钮。')
p(doc, '共享申请精确到版本：数据使用者对 RESTRICTED 版本提交申请和理由，管理员审批通过后生成 access_grant，记录审批人、审批时间、有效期和下载次数。下载时现场判断授权：必须有同版本、同人员且未过期/未撤销的授权；PUBLIC 版本的申请会被拒绝（E4201），获批某版本不表示可下载同材料的其他版本或新版本。材料新增版本不会自动继承授权；新版本必须重新申请。撤销授权或申请被驳回后，即使浏览器保留旧链接，服务端也会以 E4005 等错误拒绝。')

h(doc, '6.6  主流程实现路径与错误反馈', 2)
p(doc, '主流程 6 步在系统中的入口与服务对应如表 6-3。它与第 2 章的业务要求一致，同时说明每一步落到哪个页面、由什么服务/数据库对象完成。')
tab(['步骤', '界面入口', '服务与数据库实现'], [
    ['1 管理员录入研究所/人员/账号；负责人建立论文、作者与材料，登记实验运行', 'UI-12、UI-02、UI-03（作者/材料/实验页签）、UI-07', 'admin 服务维护 institute/person/account/person_role；papers 维护论文与作者顺序；materials 上传版本并写 material_version；experiments 登记运行并保存参数与环境'],
    ['2 发起第一批次；全部作者未确认前不能提交，管理员不能受理', 'UI-03 批次页签、UI-04、UI-01、UI-06', 'batches 事务锁定批次并冻结快照，状态从 DRAFT 到 PENDING_AUTHORS；作者逐人确认（无记录即 PENDING）；3/4 时提交返回 E4001，管理员受理不满足状态返回 E4002'],
    ['3 最后一位作者确认 → AUTHORS_CONFIRMED；负责人提交 → PENDING_REVIEW；管理员受理 → IN_REVIEW', 'UI-04 的操作按钮；UI-06 的批次入口', '确认服务在全员确认后更新状态；提交调用 sp_submit_batch_for_review（存储过程锁批次、插入 submission、更新批次）；管理员 accept 服务在事务中改为 IN_REVIEW'],
    ['4 管理员因缺少必要说明退回；负责人补充材料并新建第二批次；旧批次仍可查', 'UI-04 的“审核退回”；UI-03 材料页签上传新版本、批次页签新建批次', 'decideSubmission 要求 REJECT 时填写意见并关闭批次；新版本只追加 material_version；新建批次按当时材料/运行生成新快照，旧批次及其 P1 冻结行不改'],
    ['5 第二批次全员重新确认、提交、管理员通过归档；回查第一批次仍为当时快照', 'UI-04、UI-05、UI-06、UI-10', '第二批重新执行确认、提交、受理、审核通过；submission.decision = APPROVE 且批次 ARCHIVED；旧批次 PENDING 历史与快照不变，检索第一条批次的材料数量与确认历史仍为当时值'],
    ['6 受限版本按版本申请、审批与下载；实验结果反向追溯', 'UI-08、UI-09、UI-03 材料页签、UI-07', 'sharing 服务创建 access_request、审批后写 access_grant；下载接口现场检查版本级 grant；experiment_result 与运行、版本、参数、环境、日志通过外键与 Q3 串联']
], [5.5, 3.6, 6.4], '表 6-3  主流程步骤的系统实现路径', size=7.2)
p(doc, '错误反馈以业务错误码为骨架：接口统一返回 {ok:false,error:{code,message}}，消息为可读中文；权限不足显示“无权…”并带 E4003，版本未获授权显示 E4005，条件不足显示 E4001/E4002，版本类型不符显示 E4004。前端提交成功后提示成功并重新加载当前视图；失败时保留表单内容，显示后端返回的代码和消息；路由级致命错误（如直接访问管理员页面）显示错误页和返回工作台链接。服务重启/会话失效时 E4010 会返回登录页。')
p(doc, '界面还通过提示条说明容易误解的规则：修改作者或材料不会自动改变旧批次；新上传版本不会自动加入已开启批次或自动获得授权；负责人必须先让全部作者确认；进入 IN_REVIEW 后负责人不能再撤回；归档不等于公开。提示条帮助演示，但按钮是否出现及最终是否执行仍由服务端事务、存储过程、触发器和权限决定。')

# ============================================================ 7 测试
h(doc, '7  测试与验证', 1, page_break=True)
h(doc, '7.1  测试环境、入口与前置条件', 2)
p(doc, '测试分为两条自动化入口：npm.cmd test 执行真实 HTTP 接口与业务验收，共 29 项；npm.cmd run test:sql 检查数据库对象、约束、触发器、存储过程、权限、查询与执行计划，共 33 项。两条入口在开始前都会重置数据库，按交付顺序安装脚本并写入 sql/05-test.sql 演示数据；主测试在随机空闲端口启动真实 Express 服务，使用 Node 24 自带的 fetch、FormData 和 Blob，通过 Cookie 分别登录 7 个演示账号，不依赖 3000 端口上的开发服务。测试结果记录在 tests/last-run-main.log 与 tests/last-run-sql.log，本章“实际结果”列取自 2026-12-28 的运行日志。')
tab(['项目', '取值', '说明'], [
    ['操作系统与 Shell', 'Windows 本机；PowerShell', 'Windows 上执行 npm 需使用 npm.cmd，避免 npm.ps1 被执行策略拦截'],
    ['Node.js / npm', 'Node v24.16.0；npm 11.13.0', '使用内置 fetch/FormData/Blob；Express 4、mysql2、bcryptjs、multer'],
    ['数据库', 'MySQL 8.0.45，InnoDB', '验收使用本机独立实例（端口 3307），库名 paper_submission；脚本目标版本 MySQL 8.0.45'],
    ['测试入口', 'npm.cmd test；npm.cmd run test:sql', '分别执行 tests/run-tests.js 与 tests/run-sql-tests.js；两者均先重置数据库'],
    ['测试 HTTP 端口', '随机空闲端口', '由测试进程内启动真实服务，测试结束关闭；不占用开发服务的 3000 端口'],
    ['测试身份', '7 个演示账号的独立 Cookie 客户端', '各客户端独立保存会话，避免串用身份；口令统一为 Srhd#2026'],
    ['高权限夹具', 'MySQL 管理账号（root）', '仅用于重置库、创建临时并发/F 注入触发器与 MyISAM 标记表，finally 中清理'],
    ['测试执行日期', '2026-12-28', '对应日志中的 29/29 与 33/33 结果']
], [2.8, 5.6, 7.1], '表 7-1  测试环境与运行方式', size=7.8)

h(doc, '7.2  演示账号与初始业务状态', 2)
p(doc, '演示数据构建了一个研究所、7 个人员/账号、两篇论文（一篇主论文用于主流程，一篇对照论文用于跨项目越权验证）、一个实验任务及其运行结果。主论文有 4 位作者：3 位内部作者和 1 位外部作者；负责人李明远同时是第 1 作者/通讯作者，并且也必须本人确认。初始第一批次处于 PENDING_AUTHORS，李明远、张倩、陈浩已确认，外部作者周文彬尚无确认记录，因此进度为 3/4。')
tab(['登录名', '姓名', '角色', '在验收中的用途'], [
    ['admin', '赵敏', 'INSTITUTE_ADMIN', '研究所管理员；维护人员账号、受理/退回/通过、审批共享申请'],
    ['limingyuan', '李明远', 'PAPER_OWNER + CO_AUTHOR', '论文 1 负责人、第 1 作者/通讯作者；发起批次、上传材料、提交送审'],
    ['zhangqian', '张倩', 'CO_AUTHOR', '论文 1 第 2 作者；本人确认/撤回，E1/E2 并发用例参与者'],
    ['chenhao', '陈浩', 'PAPER_OWNER + CO_AUTHOR', '论文 1 第 3 作者；对照论文 2 的负责人，用于跨项目测试'],
    ['zhouwenbin', '周文彬', 'CO_AUTHOR', '论文 1 第 4 作者（EXTERNAL，外部合作大学）；初始未确认'],
    ['wangxiao', '王晓', 'DATA_USER', '论文 1 非作者；共享申请、下载受限版本和越权测试的主角'],
    ['liuqiang', '刘强', 'MAINTAINER', '论文 1 的授权维护成员（scope=ALL）；材料与实验维护、A3 代确认测试']
], [2.4, 1.7, 4.4, 7.0], '表 7-2  7 个演示账号及用途', size=7.8)
p(doc, '初始数据的引用关系和状态如表 7-3。资料文件由 scripts/seed-files.js 写入 storage/，版本 1–8 组成第一批次的 8 项材料；版本 9（代码 V2）和版本 10（原始数据 V2，RESTRICTED）已经存在但没有进入 batch1，后续 B2/C2/G 用例利用它们验证“新版本不自动入批、不自动授权”。版本 11、12 属于对照论文 2，其中版本 12 用于跨项目下载越权测试。')
tab(['对象', '初始值'], [
    ['研究所与管理员', '1 个研究所（INST-DEMO，科研数据汇交示范研究所）；赵敏为管理员'],
    ['主论文 paper 1', '《基于多模态时序建模的科研数据质量评估方法》；负责人李明远；4 位作者（李明远、张倩、陈浩、周文彬）；public_level=INSTITUTE；submission_status=DRAFT'],
    ['对照论文 paper 2', '《对照项目：面向科研数据共享的访问控制研究》；负责人陈浩；public_level=PROJECT；用于跨项目访问控制'],
    ['主论文作者顺序', '1 李明远（通讯）；2 张倩；3 陈浩；4 周文彬（EXTERNAL，外部合作大学计算机学院）'],
    ['维护成员', '刘强（MAINTAINER，scope=ALL，由李明远授权）'],
    ['材料与版本', '8 项材料：论文初稿、实验代码、原始数据、数据字典、实验配置、运行日志、实验结果、环境与说明；batch1 内版本 ID 为 1–8；版本 9/10 已存在但未入批；对照论文有版本 11/12'],
    ['实验与运行', '实验 1“多模态时序建模对比实验”；run 1 使用代码版本 2、原始数据版本 3、日志版本 6、结果版本 7；参数 seed=42、batch_size=64、epochs=10、fusion=cross_attention；硬件 CPU Xeon Gold 6338×2、RAM 256 GB；软件 Ubuntu 22.04 / Python 3.11.8（故意缺少关键软件版本，供退回场景使用）；状态 SUCCESS'],
    ['第一批次 batch 1', '批次序号 1，发起人李明远；状态从 DRAFT 开启为 PENDING_AUTHORS；4 位作者、3 位已确认、周文彬未确认；论文快照为版本 1；材料 8 项；实验快照 1 次']
], [2.6, 12.9], '表 7-3  初始数据结构与关键状态', size=7.8)

h(doc, '7.3  主流程与基础检查的实际结果', 2)
p(doc, '表 7-4 列出初始化、主流程 6 步的对应检查、旧批次保留、审计以及静态资源检查。测试用例按依赖顺序执行，因而主流程 7 排在并发用例之后：E2 先为 batch2 创建送审单，随后主流程 7 才 受理并批准归档。')
tab(['编号', '前置状态', '操作步骤', '预期结果', '实际结果'], [
    ['00 初始种子', '重建数据库并安装脚本后', '登录 7 个演示账号；核对 batch1 状态、作者确认、快照与材料', '7 个账号可登录；batch1=PENDING_AUTHORS；作者 4、已确认 3、周文彬未确认；快照论文版本 1；材料 8 项', '全部满足（日志 PASS：作者4、已确认3、未确认周文彬，快照论文版本1，材料8项）'],
    ['主流程1', 'batch1 PENDING_AUTHORS，3/4', '外部作者周文彬本人确认本批次', '4/4；batch1=AUTHORS_CONFIRMED；确认历史 4 条', '通过：batch1=AUTHORS_CONFIRMED，4/4 已确认，确认历史 4 条'],
    ['主流程2', 'batch1=AUTHORS_CONFIRMED', '负责人李明远提交送审；管理员赵敏受理', 'submission 1 创建，状态 SUBMITTED→ACCEPTED；batch1 PENDING_REVIEW→IN_REVIEW', '通过：submission 1 为 SUBMITTED→ACCEPTED，batch1 为 PENDING_REVIEW→IN_REVIEW'],
    ['主流程3', 'batch1 已受理，IN_REVIEW', '管理员先不带意见退回（应拒绝）；再填写意见退回', '缺意见返回 E4000；填写意见后 batch1=REJECTED，submission 1=DECIDED/REJECT；原快照与 8 项材料保留', '通过：缺意见 E4000；退回后 batch1=REJECTED，submission=DECIDED/REJECT，快照与 8 项材料保留'],
    ['主流程4', 'batch1 REJECTED', '负责人上传环境说明新版本（README V2，multipart）；比较 SHA-256；查审计', '材料 8 V2 → version 13；SHA-256 与上传文件一致；生成 MATERIAL_VERSION_CREATE 审计', '通过：version 13，SHA-256 一致，已生成 MATERIAL_VERSION_CREATE'],
    ['主流程5', '存在 README V2；batch1 已结束', '负责人新建第二批次；查看其材料版本与 batch1', 'batch2=PENDING_AUTHORS；作者 4；材料版本 1,2,3,4,5,6,7,9,10,13；batch1 仍 8 项', '通过：batch2=2、PENDING_AUTHORS，4 位作者；材料版本集合与预期一致；batch1 仍 8 项'],
    ['主流程6', 'batch2 PENDING_AUTHORS', '4 位作者在新批次中重新确认', 'batch2 4/4；确认历史 4 条；状态 AUTHORS_CONFIRMED', '通过：4/4，历史 4 条，AUTHORS_CONFIRMED'],
    ['主流程7', 'E2 已为 batch2 产生送审单，状态 PENDING_REVIEW', '管理员受理；管理员审核通过并归档；检查论文公开级别', 'batch2 ARCHIVED；submission 2=DECIDED/APPROVE；论文 public_level 仍为 INSTITUTE，不自动公开', '通过：batch2=ARCHIVED，submission 2=DECIDED/APPROVE；public_level 仍 INSTITUTE'],
    ['旧批次快照保留', 'batch1 REJECTED，batch2 ARCHIVED', '重新查询 batch1 的快照、作者确认、确认历史、材料数；查询 batch2 材料数', 'batch1 仍 REJECTED；快照、8 项材料、4 位作者确认与 4 条历史均不变；batch2 归档后材料仍为 10 项', '通过：旧批次快照/8 项材料/4 位作者确认/确认历史均未变；batch2 材料仍 10 项'],
    ['审计覆盖', '主流程和异常用例执行后', '查询 operation_log 的动作类型和确认历史数', '存在 MATERIAL_VERSION_CREATE、AUTHOR_CONFIRM、SUBMISSION_CREATE、SUBMISSION_APPROVE、SUBMISSION_REJECT、BATCH_STATUS；batch1 确认历史 4 条', '通过：上述动作均有记录，batch1 确认历史 4 条'],
    ['S1 前端入口', '服务已启动', 'GET /、/app.js、/styles.css；检查前端脚本含事件绑定', '均 HTTP 200；app.js 包含 data-action 与 data-form', '通过：三个资源均 200；前端包含事件委托绑定']
], [1.55, 3.0, 3.9, 3.7, 3.35], '表 7-4  主流程与基础检查的前置、步骤、预期和实际', size=6.8)

h(doc, '7.4  异常、越权与并发用例的实际结果', 2)
p(doc, '表 7-5 覆盖任务书验收要求的 A–G 七类异常/并发：A 未满足前置条件的提交/受理/审核/确认；B 变更冻结内容必须新建批次；C 角色边界、跨项目访问和非本人确认；D 重复确认/重复提交；E 提交与撤回确认并发；F 事务中途失败回滚；G 获批版本之外的下载拒绝与授权不随更新扩大。其中 B3 与 C2 合并为一个连续用例（作者名单变更后新建批次，同时验证外部作者不能确认非本人批次）。')
tab(['编号', '前置状态', '操作步骤', '预期结果', '实际结果'], [
    ['A1', 'batch1 PENDING_AUTHORS，3/4，周文彬未确认', '负责人直接调用提交送审接口', '拒绝；E4001；不生成送审单', 'E4001：还有 1 位作者未确认，无法提交送审；无送审单'],
    ['A2', 'batch1 尚未提交（PENDING_AUTHORS，3/4）', '管理员调用受理/审核；负责人调用受理/审核；管理员尝试代确认；管理员发送提醒；负责人尝试发送提醒', '管理员受理和审核均 E4002；负责人受理/审核 E4003；管理员确认 E4003；管理员提醒成功且仅周文彬待办可见；负责人提醒 E4003', '受理/审核 E4002/E4002；负责人受理/审核 E4003/E4003；管理员确认 E4003；管理员提醒 1 人且周文彬待办可见（已确认者不可见）；负责人提醒 E4003'],
    ['A3', '名单 4 人，3/4；王晓、刘强、赵敏不在本批次名单', '非名单人员携带他人 person_id 尝试确认', '均被拒；E4003；确认仍 3/4，周文彬仍 PENDING', '王晓/刘强/赵敏均 E4003；确认仍 3/4，周文彬仍 PENDING'],
    ['A4', '空作者名单的论文', '直接建批次；尝试保存空名单', 'E4001；不生成批次', '建批次 E4001、空作者名单 E4001；未生成批次'],
    ['C1', '数据使用者、非负责人、其他项目负责人等身份', '调用管理接口/审计；非负责人建批次；跨项目访问论文和文件', '角色边界和跨项目请求均被拒：E4003', '管理接口 E4003/E4003，审计 E4003，非负责人建批次 E4003，跨项目论文/文件 E4003/E4003'],
    ['B1', 'batch1 处于活跃状态', '负责人修改当前作者名单；修改论文基本信息', 'E4002；标题、作者名单与快照内容保持不变（4 作者/8 材料）', '作者修改 E4002、论文修改 E4002；标题与名单保持不变（4 作者/8 材料）'],
    ['D1', 'batch1 3/4，已有 3 条确认历史', '已确认作者重复确认', '不产生重复有效确认记录和历史；历史仍 3 条', '确认历史 3→3；确认人数仍 3/4'],
    ['B2', 'batch2 活跃（AUTHORS_CONFIRMED），当前 10 项材料', '负责人上传原始数据 V3（version 14，RESTRICTED）；检查 batch2 与 batch1', '新版本不自动进入当前批次；batch2 仍 10 项，batch1 仍 8 项', '原始数据 V3 → version 14，batch2 仍 10 项，batch1 仍 8 项'],
    ['F', 'batch2=AUTHORS_CONFIRMED；root 临时创建 BEFORE INSERT ON submission 的 SIGNAL 触发器', '负责人提交送审（触发器使送审单插入失败）', 'E5000；batch2 仍 AUTHORS_CONFIRMED；submission 计数 0（事务完整回滚）', 'E5000：提交送审事务失败：TEST_INJECTED_SUBMISSION_FAILURE；batch2 仍 AUTHORS_CONFIRMED，submission 计数 0'],
    ['E1', 'batch2=AUTHORS_CONFIRMED；临时 MyISAM 标记表 + author_confirmation UPDATE 的 SLEEP 触发器；张倩发起撤回', '等待 withdraw 标记后负责人并发提交；结束后恢复张倩确认', '撤回先完成→PENDING_AUTHORS；提交被拒 E4001 或 E4002；无送审单；恢复后 AUTHORS_CONFIRMED', '撤回成功→PENDING_AUTHORS；提交被拒 E4001（还有 1 位作者未确认）；无送审单；恢复确认后 AUTHORS_CONFIRMED'],
    ['E2', 'batch2=AUTHORS_CONFIRMED；临时 submission INSERT 的 SLEEP 触发器；负责人先提交', '等待 submit 标记后张倩并发撤回', '提交成功→PENDING_REVIEW；撤回被拒 E4002；确认仍 4/4', '提交成功→PENDING_REVIEW，submission=SUBMITTED；撤回 E4002，确认仍 4/4'],
    ['D2', 'E2 后 batch2 PENDING_REVIEW，已有 1 张送审单', '负责人重复提交送审', 'E4002；送审单计数保持 1', 'E4002：批次状态不允许提交送审（当前：PENDING_REVIEW）；提交单计数=1'],
    ['G1', '王晓（DATA_USER）已登录；存在 PUBLIC 版本和受限版本 10', '对 PUBLIC 版本申请；对 version10 已存在请求后重复申请', 'PUBLIC 申请返回 E4201；受限版本首次与重复请求返回同一请求 1；数据库只有 1 条', 'PUBLIC 申请 E4201；version10 首次与重复均返回请求 1，数据库仅 1 条'],
    ['G2', '请求 1 待审批', '管理员赵敏批准请求 1，设置有效期至 2026-12-29；查看授权与申请', 'request 1=APPROVED；审批人赵敏；grant 1 仅 version10，valid_to=2026-12-29；我的授权可见', '通过：request 1=APPROVED，审批人赵敏；grant 1 仅 version10、有效期至 2026-12-29；我的授权列表可见'],
    ['G3', 'grant 1 仅包含 version10；王晓另有受限版本 3/9 和 version 14 等', '下载 version10；尝试下载 version3、新版本 V3（14）和对照项目 version12', 'version10 下载成功且 SHA-256 一致；version3 与新 V3 拒绝 E4005；对照项目版本拒绝 E4003', 'version10 下载成功（SHA-256=e3e67dcafc4b…，raw-data-v2.csv）；version3 E4005，新版本 V3 E4005，其他项目 version12 E4003'],
    ['G4', '存在待审批的受限版本请求 2', '管理员不带意见驳回（应拒绝）；填写意见驳回；尝试下载对应 version9', '缺意见 E4000；request 2=REJECTED；下载 version9 被拒 E4005', 'E4000（驳回必须填意见）；请求 2=REJECTED；下载 version9 被拒 E4005'],
    ['G5', '王晓持有有效 grant 1（version10）', '管理员撤销 grant 1；再次下载 version10；查询我的授权', 'grant=REVOKED；下载 E4005；授权列表不再显示', 'grant 1=REVOKED；再次下载 version10 返回 E4005；我的授权列表不再显示该授权'],
    ['B3/C2', 'batch2 已归档、论文当前作者 4 人', '负责人把论文作者改为 3 人（删除周文彬）；查旧 batch2；新建 batch3（草稿）；周文彬尝试确认 batch3；删除草稿并查询', '论文作者 3 人；旧 batch2 仍 4 作者 4 确认；batch3 DRAFT 3 作者、含新版本；周文彬 E4003 且草稿无确认变化；删除成功，随后查询 E4040，论文无未结束批次', '论文当前作者 3 人；旧 batch2 仍 4/4；新建 batch3=3（DRAFT，3 作者，含 V3 与 README 新版本）；周文彬确认 E4003；草稿删除成功，随后读取 E4040；论文无未结束批次']
], [1.4, 3.3, 4.1, 3.5, 3.2], '表 7-5  A–G 异常、越权与并发用例的实际结果', size=6.7)
p(doc, 'E1/E2 的并发窗口通过可重复夹具构造，而不是依赖运行时序：测试用管理账号创建 MyISAM 标记表 test_race_marker，并在 author_confirmation 的 UPDATE 或 submission 的 INSERT 上创建带 DO SLEEP(1.0) 的 BEFORE 触发器；一个请求进入后先插入标记，另一个请求在 waitForMarker 观察到标记后发出。这样保证了两个 HTTP 请求真实重叠在同一批次行上。测试在 finally 中删除临时触发器和标记表，主测试结束的 finally 也兜底清理；正式交付的 SQL 脚本不包含这些测试对象。')
p(doc, 'F 的失败注入同样只存在于测试运行期间：root 临时创建 BEFORE INSERT ON submission 的触发器并 SIGNAL SQLSTATE 45000。日志中出现的 TestInjection 堆栈（[E5000] AppError: 提交送审事务失败：TEST_INJECTED_SUBMISSION_FAILURE）是预期证据，不代表交付代码存在未处理异常；执行完用例后触发器被 DROP，用例自身 PASS。')

h(doc, '7.5  SQL 自动化测试的 33 项结果', 2)
p(doc, 'SQL 测试入口在重置数据库与演示种子后运行：以管理账号核对对象数量、约束、权限与临时操作，以应用账号 srhd_app 验证只追加限制、存储过程执行与查询可读性；同时执行 sql/02-query.sql 和两条 EXPLAIN。下表按测试输出顺序汇总 33 个断言，编号为报告阅读顺序，实际脚本中的断言名称见 tests/run-sql-tests.js。')
tab(['序号', '检查项', '预期', '实际'], [
    ['1', '基表数量', '24', '24'],
    ['2', '视图数量', '2', '2'],
    ['3', '存储过程数量', '1', '1'],
    ['4', '外键数量', '53', '53'],
    ['5', '外键删除/更新规则非 RESTRICT 的数量', '0', '0'],
    ['6', 'CHECK 约束数量', '28', '28'],
    ['7', '角色参考数据', '5', '5'],
    ['8', '触发器总数（P0+P1+审计）', '32（20+9+3）', '32'],
    ['9', '20 个 P0 触发器全部安装', '全部存在', '通过'],
    ['10', '9 个 P1 触发器全部安装', '全部存在', '通过'],
    ['11', '3 个审计触发器全部安装', '全部存在', '通过'],
    ['12', 'v_submission_overview 可查询且与种子批次一致', '可查询且一致', '通过'],
    ['13', 'v_batch_confirmation_progress 可查询且进度为 3/4', '3/4', '通过'],
    ['14', '全部材料版本在 storage 有对应文件', '缺失数 0', '0'],
    ['15', 'P0：operation_log 禁止 UPDATE', 'SQLSTATE 45000，消息含 E4102', 'E4102'],
    ['16', 'P0：confirmation_history 禁止 DELETE', '消息含 E4101', 'E4101'],
    ['17', 'P0：author_confirmation 禁止 DELETE', '消息含 E4103', 'E4103'],
    ['18', '应用账号无 material_version UPDATE 权限', 'MySQL 1142 拒绝', '1142'],
    ['19', '存储过程拒绝 3/4 批次提交（p_ok）', '0', '0'],
    ['20', '存储过程返回码', 'E4001', 'E4001'],
    ['21', '失败消息含未确认人数', '包含未确认人数', '通过'],
    ['22', '失败时 p_submission_id', 'NULL', 'NULL'],
    ['23', '失败提交后 submission 行数', '0', '0'],
    ['24', '管理员调用提交过程', 'E4003', 'E4003'],
    ['25', '失败提交后批次状态', '仍为 PENDING_AUTHORS', 'PENDING_AUTHORS'],
    ['26', '02-query.sql 可由应用账号只读执行', '可执行', '通过'],
    ['27', 'Q1 输出作者确认明细且包含未确认作者', '有输出且包含未确认作者', '通过'],
    ['28', 'Q2 输出研究所未完成确认论文', '有输出', '通过'],
    ['29', 'Q3 输出结果反向追溯（含代码/数据/日志版本）', '有输出且包含各版本', '通过'],
    ['30', 'EXPLAIN 作者待办可执行', '可执行', '通过'],
    ['31', '作者待办执行计划使用索引', '使用 person_id 索引', 'ba:ref idx_batch_author_person_id；b/p eq_ref PRIMARY'],
    ['32', 'EXPLAIN 结果反向追溯可执行', '可执行', '通过'],
    ['33', '结果反向追溯执行计划使用索引', '使用 result_version_id 索引', 'er:ref idx_experiment_result_result_version_id；run/cv/dv eq_ref PRIMARY']
], [1.0, 7.4, 3.8, 3.3], '表 7-6  SQL 自动化测试的 33 项断言', size=6.8)
p(doc, 'SQL 测试日志还给出两条代表查询的实际访问路径：作者待办使用 idx_batch_author_person_id 后再按主键回表 submission_batch 与 paper；结果反向追溯使用 idx_experiment_result_result_version_id 后再按主键取运行及代码/数据版本。这与第 4 章表 4-8 的解释一致。')

h(doc, '7.6  测试结论与可重复性', 2, page_break=True)
p(doc, '2026-12-28 的最终运行结果为：npm.cmd test 共 29 项、通过 29 项、失败 0 项；npm.cmd run test:sql 共 33 项、通过 33 项、失败 0 项。主流程 6 步、A–G 七类异常/并发、对象数量与完整性约束、P0 只追加、权限、存储过程、查询与两条执行计划均按预期通过。日志完整保留在 tests/last-run-main.log 与 tests/last-run-sql.log，tests/README.md 说明文件、夹具与运行命令。')
bullet(doc, '可重复性：测试每次重置库并安装相同版本的脚本；并发夹具通过标记表确定两个请求的实际先后，结束后清理；主要断言用数据库查询核对最终状态，而不是只看接口返回。')
bullet(doc, '独立性：HTTP 测试以 7 个独立 Cookie 客户端登录不同身份；不依赖前端的状态或缓存。SQL 测试分别使用管理账号和最小权限的应用账号，能验证权限边界。')
bullet(doc, '演示前重置：主测试执行后数据库留在测试后的状态；若需要初始 3/4 的演示起点，运行 npm.cmd run db:reset。测试中包含的临时 F/并发触发器不是交付数据库对象。')
bullet(doc, '限制：并发测试依赖 MySQL 管理账号权限，且只对提交/撤回确认这一对关键竞争做了可重复验证；其余并发安全由事务、唯一键和行锁设计保证。自动化测试不在生产库运行。')

# ============================================================ 8 部署说明摘要
h(doc, '8  部署说明摘要', 1, page_break=True)
p(doc, '完整部署步骤、配置项、验收命令与故障排查见 docs/06-部署说明.md，本章给出答辩和验收需要的摘要。系统按本地单机部署设计：一个 MySQL 8.0 实例、一个 Node.js 进程、一个本地 storage 目录；MySQL 中只保存文件元数据和 storage_key，真实文件放在文件系统。部署时必须把数据库备份与 storage 目录作为一对同时处理，否则会出现“有记录无文件”或“有文件无记录”。')

h(doc, '8.1  运行环境', 2)
tab(['项目', '要求/验收环境', '说明'], [
    ['操作系统', 'Windows 11（验收）；其他支持 Node 与 MySQL 的系统亦可', '文档按 Windows PowerShell 编写'],
    ['数据库', 'MySQL 8.0.16+，InnoDB；验收为 8.0.45', '需要 CHECK、生成列、JSON 函数与外键；字符集 utf8mb4_0900_ai_ci'],
    ['Node.js / npm', 'Node 24.x；验收为 v24.16.0、npm 11.13.0', 'Windows 上使用 npm.cmd，避免 npm.ps1 被执行策略拦截'],
    ['MySQL 客户端', '8.0.x；验收为 8.0.45', 'db:reset 调用 mysql 客户端执行 SQL；可用 SRHD_MYSQL_CLIENT 指定路径'],
    ['后端依赖', 'express 4.22.3、mysql2 3.27.0、bcryptjs 3.0.3、multer 2.5.0', '由 package.json 固定大版本；无 Java、Redis、消息队列或对象存储'],
    ['浏览器', 'Microsoft Edge 或 Google Chrome', '原生 HTML/CSS/JS，不需要构建工具'],
    ['Python（可选）', '仅用于重新生成 docs/figures 等文档材料', '不是运行平台的必需依赖；生成脚本位于 build/']
], [2.3, 6.6, 6.6], '表 8-1  运行环境要求与验收环境', size=8.2)

h(doc, '8.2  配置项', 2)
p(doc, '配置从工作区 .env 读取，同名环境变量优先；.env 不提交到版本库。数据库账号 srhd_app 只获得业务所需的最小权限，管理账号 root 只用于重置数据库和创建测试夹具，不写入应用运行路径。')
tab(['变量', '默认值', '用途'], [
    ['SRHD_APP_PORT', '3000', '应用监听端口；也可用 PORT'],
    ['SRHD_DB_HOST / SRHD_DB_PORT', '127.0.0.1 / 3306', '验收使用独立实例时改为 3307'],
    ['SRHD_DB_NAME', 'paper_submission', '应用数据库名'],
    ['SRHD_DB_USER / SRHD_DB_PASSWORD', 'srhd_app / Srhd_App_2026!', '应用数据库账号；生产环境必须更换口令'],
    ['SRHD_DB_ADMIN_USER / SRHD_DB_ADMIN_PASSWORD', 'root / 空', '重置数据库与测试夹具使用；仅本机'],
    ['SRHD_STORAGE_DIR / SRHD_UPLOAD_DIR', 'storage/ / storage/uploads/', '文件根目录与上传目录；storage_key 相对文件根目录'],
    ['SRHD_MAX_UPLOAD_MB', '20', '单文件上传上限（MB）'],
    ['SRHD_SESSION_HOURS', '8', '登录会话有效期；会话保存在进程内存中'],
    ['SRHD_DB_POOL', '10', 'mysql2 连接池大小'],
    ['SRHD_MYSQL_CLIENT', '自动查找 MySQL 安装路径', '指定 mysql.exe 路径；通常无需设置']
], [5.8, 5.0, 4.7], '表 8-2  主要配置项', size=8.0)

h(doc, '8.3  初始化、启动与验证', 2)
num(doc, '安装依赖：在工作区执行 npm.cmd install。')
num(doc, '初始化数据库：执行 npm.cmd run db:reset。该命令会清空并重建 paper_submission、清空 storage/uploads、生成种子文件，并按顺序安装全部 SQL 脚本与演示数据。')
num(doc, '启动应用：执行 npm.cmd start；默认访问 http://127.0.0.1:3000，健康检查为 GET /api/health。')
num(doc, '登录演示：用演示账号（表 8-3）登录；初始口令统一为 Srhd#2026。验收成功后如需保留初始状态，再次执行 npm.cmd run db:reset。')
p(doc, '数据库重置的固定执行顺序是：sql/01-schema.sql（24 张表与 2 个视图）→ sql/04-trigger.sql（20 个 P0 触发器）→ sql/04-trigger-p1.sql（9 个 P1 快照冻结触发器）→ sql/04-trigger-audit.sql（3 个审计触发器）→ sql/03-proc.sql（提交送审存储过程）→ sql/05-test.sql（角色与演示数据）→ sql/06-permission.sql（应用账号授权）。sql/02-query.sql 是只读查询与 EXPLAIN 脚本，单独执行，不参与重置。')
code(doc, 'npm.cmd install\nnpm.cmd run db:reset\nnpm.cmd start\n# 另开终端验证\nInvoke-RestMethod http://127.0.0.1:3000/api/health')
p(doc, '06-permission.sql 首次对 srhd_app 执行 REVOKE 时会出现 ERROR 1141（尚无该授权），这是幂等授权的预期输出，不影响后续 GRANT；db:reset 使用 mysql 客户端的 --force 选项继续执行。手工执行时应使用 mysql --force，或直接使用 db:reset。')

h(doc, '8.4  本机验收的独立数据库实例', 2)
p(doc, '验收机器原有的 MySQL80 服务监听 3306，但 root 口令未知，无法在不影响系统服务的情况下使用；因此验收文档给出一个不修改系统服务的独立实例：数据目录 C:/Users/BronyaGriseo/srhd-mysql-data，端口 3307，仅监听 127.0.0.1，关闭 X Protocol 与 binlog，root 为空口令（仅本地验收使用），工作区 .env 指向 127.0.0.1:3307。这个做法只影响验收环境，不改变交付脚本或应用代码。')
code(doc, "& 'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysqld.exe' --no-defaults `\n  --basedir='C:/Program Files/MySQL/MySQL Server 8.0' `\n  --datadir=C:/Users/BronyaGriseo/srhd-mysql-data `\n  --port=3307 --bind-address=127.0.0.1 --mysqlx=OFF --skip-log-bin `\n  --character-set-server=utf8mb4 --collation-server=utf8mb4_0900_ai_ci`")
p(doc, '若使用标准 3306 实例，只需在 .env 中填写本机可用的 MySQL 端口、管理账号与口令，然后执行 npm.cmd run db:reset。注意不要对已有业务库执行重置命令，因为它会 DROP 并重建 paper_submission。')

h(doc, '8.5  演示账号', 2)
p(doc, '演示数据包含 7 个账号，覆盖 5 类角色和全部验收身份。账号与人员一一绑定；论文负责人李明远同时是作者，因此也必须本人确认；外部作者周文彬初始未确认；王晓不是作者，专门用于验证“存在论文关系才能访问”的边界。')
tab(['登录名', '姓名', '角色/身份', '验收用途'], [
    ['admin', '赵敏', 'INSTITUTE_ADMIN', '研究所管理员；维护人员账号、发送提醒、受理/审核、审批共享、查看审计'],
    ['limingyuan', '李明远', 'PAPER_OWNER + CO_AUTHOR', '论文 1 负责人、第 1 作者/通讯作者；其本人也须确认；负责提交与建新批次'],
    ['zhangqian', '张倩', 'CO_AUTHOR', '论文 1 第 2 作者；用于并发撤回确认与重新确认'],
    ['chenhao', '陈浩', 'PAPER_OWNER + CO_AUTHOR', '论文 1 第 3 作者、对照论文 2 负责人；用于跨项目边界'],
    ['zhouwenbin', '周文彬', 'CO_AUTHOR（外部作者）', '论文 1 第 4 作者；初始未确认，用于 3/4 进度、提醒和最终确认'],
    ['wangxiao', '王晓', 'DATA_USER', '非作者数据使用者；用于公开/受限版本申请、审批与版本级下载'],
    ['liuqiang', '刘强', 'MAINTAINER', '论文 1 授权维护成员（scope=ALL）；用于维护权限与“维护成员不能确认”']
], [1.8, 1.4, 4.0, 8.3], '表 8-3  演示账号、角色与用途', size=7.8)

h(doc, '8.6  文件存储、备份与常见问题', 2)
bullet(doc, '**文件只追加**：material 表示稳定的材料目录，material_version 每次上传新增一行；文件名、格式、大小、storage_key、SHA-256、上传人、时间与修改说明入库，文件内容不入库。旧版本与新版本并存，数据库触发器禁止普通更新/删除 material_version。')
bullet(doc, '**路径保护**：storage_key 是相对 storageRoot 的路径；下载前用 path.resolve 检查其位于 storageRoot 之内，且文件存在。移动或删除磁盘文件会导致下载返回 E4040/文件缺失，不能靠改库绕过。')
bullet(doc, '**备份**：数据库逻辑备份与 storage 目录一起备份、一起恢复；只备份数据库会丢失文件内容，只备份文件会丢失版本元数据与授权记录。')
bullet(doc, '**会话**：会话保存在 Node 进程内存中；重启服务后旧 Cookie 失效，需重新登录。这是单实例部署的刻意简化，见第 10 章。')
tab(['现象', '原因与处理'], [
    ['npm.ps1 无法加载/被执行策略拦截', '在 PowerShell 中改用 npm.cmd，或在当前进程调整执行策略后重试'],
    ['首次执行 06-permission.sql 报 ERROR 1141', 'REVOKE 的授权尚不存在，属预期；继续执行即可，推荐使用 npm.cmd run db:reset'],
    ['mysql 不是内部或外部命令', '把 MySQL bin 加入 PATH，或在 .env 设置 SRHD_MYSQL_CLIENT 为 mysql.exe 的绝对路径'],
    ['3306 登录被拒', '使用可用的本机实例，或按 docs/06 附录 A 启动 3307 独立实例并修改 SRHD_DB_PORT'],
    ['重启服务后立即跳回登录页', '进程内会话失效，重新登录；这是预期行为'],
    ['下载返回 E4040 或提示文件不存在', '检查 storage 目录是否随仓库/备份一起保留，storage_key 是否为相对路径且未越出 storageRoot']
], [4.8, 10.7], '表 8-4  部署与演示中的常见问题', size=7.8)

# ============================================================ 9 演示与分工
h(doc, '9  演示与分工', 1, page_break=True)
h(doc, '9.1  演示准备', 2)
p(doc, '正式演示前执行 npm.cmd run db:reset，确保数据库回到初始种子：batch1 为 PENDING_AUTHORS、3/4 已确认、周文彬未确认、8 项材料版本均已冻结，实验 run1 的软件环境故意缺少关键软件版本。启动 npm.cmd start 后用浏览器打开 http://127.0.0.1:3000；建议提前打开管理员赵敏、负责人李明远、外部作者周文彬和数据使用者王晓四个浏览器配置或隐私窗口，避免会话串用。')
p(doc, '演示时可以使用已种子的论文、材料与实验记录直接推进流程，不必重新录入全部基础数据；如果评委要求验证录入能力，再在 UI-12 新建人员账号、在 UI-02/UI-03 新建论文与材料、在 UI-07 登记实验运行。两种方式使用同一套权限、事务和数据库触发器。')

h(doc, '9.2  主流程六步演示脚本', 2)
p(doc, '表 9-1 按课程主流程六步组织。每一步都给出操作人、界面入口和现场应看到的结果；括号中的测试编号对应第 7 章的可复跑证据。')
tab(['步骤', '操作人与操作', '界面入口', '现场观察结果'], [
    ['1 建档与登记', '管理员维护研究所、人员档案、账号与角色；负责人李明远检查论文、4 位作者（3 内部 + 1 外部）、材料版本与实验 run1', 'UI-12；UI-02；UI-03 作者/材料/实验页签；UI-07', '人员与账号分离，角色分配有历史；论文作者顺序与通讯作者正确；每个材料版本有版本号、SHA-256 与存储标识；run1 的参数与环境已登记且软件环境缺少关键版本'],
    ['2 第一批次与提醒', '负责人发起批次 1（可先由演示数据展示已发起的 3/4 状态）；管理员打开审核看板/批次详情，发送站内提醒；负责人尝试提交；管理员尝试受理', 'UI-03；UI-04；UI-06；UI-01', '进度为 3/4，未确认名单含周文彬；管理员提醒发送后，周文彬工作台出现“管理员提醒”，已确认作者和负责人看不到；负责人提交返回 E4001，管理员受理/审核返回 E4002，管理员不能代确认（A1/A2）'],
    ['3 确认、提交、受理', '周文彬本人确认；李明远提交；赵敏受理', 'UI-04；UI-05；UI-06', '批次从 PENDING_AUTHORS→AUTHORS_CONFIRMED→PENDING_REVIEW→IN_REVIEW；送审单 SUBMITTED→ACCEPTED；3/4 时提交被拒的提示消失（主流程 1–2）'],
    ['4 退回与第二批次', '管理员因软件环境缺少 PyTorch/CUDA 等信息填写意见退回；负责人上传 demo-files/README-env-v2.txt 形成新的环境说明版本并新建批次 2', 'UI-04 退回；UI-03 材料上传/批次页签', '退回后批次 REJECTED、送审单 DECIDED/REJECT 且保留意见；上传 README V2 产生新版本和 MATERIAL_VERSION_CREATE 审计，旧版本保留；batch2 冻结当前论文、4 位作者与新版材料清单，batch1 仍显示当时 8 项材料（主流程 3–5）'],
    ['5 重新确认与归档', '4 位作者（含负责人）在 batch2 逐人重新确认；负责人提交；管理员受理并 APPROVE；回查 batch1', 'UI-04；UI-05；UI-06；UI-10', 'batch2 4/4 后进入 ARCHIVED，送审单 DECIDED/APPROVE；论文 public_level 仍为 INSTITUTE，不自动公开；batch1 仍为 REJECTED，快照、8 项材料、4 条确认和 4 条历史未变（主流程 6–7、旧批次回查）'],
    ['6 版本级共享与反向追溯', '王晓申请 version 10（原始数据 V2，RESTRICTED）；赵敏审批；王晓只下载获批版本；尝试其他受限版本与其他项目版本；从结果文件反查运行', 'UI-08；UI-09；UI-03 材料页签；UI-07', '申请理由、审批人、时间、结论与获准范围可查；下载 version10 成功且 SHA-256 一致，version3、后续 V3 与对照项目 version12 被拒（分别 E4005/E4003）；从结果版本可追到运行、实际代码/数据/日志版本、参数、软硬件环境与所属批次（G1–G5）']
], [1.9, 5.0, 3.1, 5.5], '表 9-1  主流程六步演示脚本', size=7.3)

h(doc, '9.3  异常与并发现场应对', 2)
p(doc, '若评委要求现场验证异常路径，优先用浏览器演示权限与状态拒绝，再用第 7 章测试生成的可复跑证据说明并发与事务。直接调用后端接口时仍会经过同一套服务端检查，不能通过去掉按钮绕过。')
tab(['类别', '现场验证方式', '应看到的结果'], [
    ['A 未满足前置条件', '在 3/4 时由负责人直接调用提交接口；管理员尝试受理/审核/确认；空作者名单建批次', '提交 E4001、受理/审核 E4002、管理员确认 E4003；空名单 E4001 且不生成批次'],
    ['B 修改冻结内容', '批次活跃时尝试修改作者名单/论文基本信息；上传新版本后检查当前批次', '当前修改被 E4002 拒绝；新版本不自动进入活跃批次；要变更须结束旧批次并新建批次重新确认'],
    ['C 越权与代确认', '用王晓/刘强/赵敏调用确认接口并伪造 person_id；用其他项目负责人访问论文/材料', '非名单作者或非本人一律 E4003（外部作者也只能确认本人批次）；跨项目 E4003'],
    ['D 重复操作', '重复确认；重复提交送审', '确认幂等、不新增历史；提交 E4002 且送审单仍只有 1 条'],
    ['E 提交/撤回并发', '运行 npm.cmd test 的 E1/E2 夹具，或按 tests/README 的标记表步骤复现', '撤回先完成→批次 PENDING_AUTHORS，提交 E4001；提交先完成→PENDING_REVIEW，撤回 E4002；不会出现条件不满足仍送审'],
    ['F 事务中途失败', '使用测试的临时 BEFORE INSERT 触发器注入 submission 插入失败', '返回 E5000；批次仍 AUTHORS_CONFIRMED；submission 计数 0，证明状态与业务记录一起回滚'],
    ['G 授权不扩大', '获批 version10 后尝试下载 version3、后续 V3 与对照项目 version12；撤销授权后再下载', '分别 E4005 或 E4003；撤销后 E4005；获批某版本不代表其他材料或新版本']
], [2.2, 7.2, 6.1], '表 9-2  A–G 异常/并发的现场验证与预期', size=7.8)

h(doc, '9.4  团队分工', 2)
p(doc, '分工沿用 docs/01 项目任务书表 7-1，真实姓名以组队表为准。每位成员不仅负责实现，还要能解释自己负责的表结构、SQL 或业务处理；答辩时按“我负责什么—关键规则在哪里—如何证明”的顺序说明。')
tab(['成员', '负责范围', '主要交付与答辩重点'], [
    ['成员一（组长）', '数据建模与 SQL 结构：组织权限、论文材料、批次确认表；E-R、逻辑结构、索引/约束、规范化与数据字典、批次快照设计', 'docs/00、docs/02、docs/03（含数据字典 xlsx）、sql/01-schema.sql；能解释 24 表关系、53 个 RESTRICT 外键、复合外键、生成列 active_paper_id 与确认无 PENDING 行等取舍'],
    ['成员二', '服务端与事务：送审/审核/确认状态机，提交存储过程与并发控制，P0/P1/审计触发器，共享授权与下载鉴权，权限脚本', 'app/、sql/03-proc.sql、sql/04-trigger*.sql、sql/06-permission.sql；能解释锁顺序、事务回滚、BATCH_REMIND 仅写日志、版本级 access_grant'],
    ['成员三', '前端与交互：全部页面与权限入口、批次详情与审核看板、作者确认、实验追溯、共享申请/审批、下载入口；原型与界面说明', 'public/、prototype/、docs/04；能解释页面如何合并、按钮如何按权限收敛、前端为何不能替代后端校验、提醒在待办中的展示'],
    ['成员四', '测试与文档：HTTP/SQL 自动化验收、A–G 异常与并发工具、部署说明、项目报告统稿、阶段汇报', 'tests/、tests/README.md、docs/06、docs/07、docs/05；能复述每个用例的前置/步骤/预期/实际、并发夹具、日志与 29/29、33/33、35/35 结果']
], [1.8, 6.7, 7.0], '表 9-3  成员分工与答辩重点', size=7.8)

h(doc, '9.5  常见追问与回答要点', 2)
tab(['问题', '回答要点'], [
    ['为什么确认表没有 PENDING 行？', '未确认由“本批次名单存在、确认表无记录”表达；视图用 COALESCE 推导 PENDING。这样每批次每人最多一条当前有效记录，避免重复有效确认；确认历史单独一张只追加表'],
    ['为什么既要有存储过程还要有服务层检查？', '服务层负责身份、同所、论文关系、公开范围与友好错误；存储过程负责提交送审这一类跨表业务的原子校验与状态更新，数据库 CHECK/外键/触发器兜底绕过接口的写入。两层职责不同，不是重复劳动'],
    ['提交与撤回并发靠什么？', '提交存储过程先锁 submission_batch 行，撤回确认同样先锁批次行再锁确认行；锁顺序一致，后拿到锁的事务会看到最新状态并再次校验。E1/E2 用可重复夹具真实重叠验证，失败的提交不留下送审单'],
    ['为什么归档不等于公开？', 'ARCHIVED 只表示该批次审核通过并冻结，论文 public_level 仍由负责人维护、材料版本 access_level 仍由版本控制；授权只到 version_id，新增版本不自动继承，所以归档不会自动扩大可见范围'],
    ['提醒是不是邮件？', '当前实现是站内提醒（operation_log + 个人待办），满足正式提交前管理员可查看进度和发送提醒的基础规则；邮件邀请、邮件提醒与催办策略属于提高要求，未实现，报告边界中明确说明'],
    ['如何证明旧批次没被覆盖？', 'batch1 与 batch2 分别保留独立快照、材料清单、确认记录与历史；P1 触发器冻结非 DRAFT 快照，P0 触发器防删改确认历史/操作日志；第 7 章旧批次回查用例逐项核对 8 项旧材料、4 位作者确认与历史条数']
], [4.2, 11.3], '表 9-4  答辩常见追问与回答要点', size=7.8)

# ============================================================ 10 总结
h(doc, '10  总结与边界', 1, page_break=True)
h(doc, '10.1  完成情况', 2)
p(doc, '项目按“先完成基础要求、再讨论提高要求”的顺序交付。课程要求中的数据库设计、数据库编程、应用实现、测试材料、部署说明、演示与分工六类成果均已落库，且可以用固定命令复跑。')
bullet(doc, '**数据库设计**：24 张基表、205 个字段、53 个外键（全部 ON DELETE/UPDATE RESTRICT）、28 条 CHECK、21 个唯一约束、2 个视图；覆盖组织权限、论文材料、批次确认、送审、实验追溯、共享审计六个域。题目点名的完整性规则均有落点：同论文作者/顺序唯一，同论文批次号与同材料版本号唯一，确认记录的复合外键指向批次作者名单，active_paper_id 生成列保证同时最多一个未结束批次，实验运行显式引用实际版本。')
bullet(doc, '**数据库编程**：2 个汇交总览/进度视图、sql/02-query.sql 中的 Q1–Q5（含三类必查查询）、承担提交送审业务的 sp_submit_batch_for_review、32 个触发器（20 P0 + 9 P1 + 3 审计）；关键历史只追加，快照在 DRAFT 后冻结，审计覆盖作者确认、材料新版本、送审创建/受理/审核结论；应用账号只授予最小权限。')
bullet(doc, '**应用与界面**：Express 4 + mysql2 后端，原生单页前端；覆盖登录与个人待办、人员账号、论文与材料、作者确认、管理员审核、实验追溯、共享申请/审批、归档与审计共 13 个界面；管理员站内提醒补齐了“正式提交前可查看进度并发送提醒”的基础规则。')
bullet(doc, '**测试与文档**：29 项 HTTP 验收、33 项 SQL 验收、35 项交付物一致性检查均通过；主流程 6 步与 A–G 七类异常/并发均有前置、步骤、预期、实际与日志；部署说明、项目报告、阶段汇报、数据字典与分工已同步。')
p(doc, '最近一次验证结果为：npm.cmd test 29/29、npm.cmd run test:sql 33/33、python build/check_consistency.py 35/35。测试日志保存在 tests/last-run-main.log 与 tests/last-run-sql.log，报告第 7 章与 9.4 节分别给出结果和分工。')

h(doc, '10.2  已知边界与限制', 2)
bullet(doc, '**提醒仅站内**：管理员可查看进度并在 PENDING_AUTHORS/AUTHORS_CONFIRMED 发送提醒，提醒写入 operation_log 并进入个人待办；不包含邮件邀请、邮件提醒、催办策略等提高要求，也不发送真实邮件。')
bullet(doc, '**单实例、内存会话**：会话保存在 Node 进程内，服务重启后失效，不支持多实例共享会话；适合本地单机部署。生产化需要 HTTPS、Secure Cookie、登录限流、外部会话或单点登录。')
bullet(doc, '**本地文件存储**：文件在磁盘 storage 目录，数据库只保存元数据和 storage_key；没有对象存储、内容去重、文件杀毒或断点续传，单文件默认上限 20MB。备份必须同时覆盖数据库与 storage。')
bullet(doc, '**MySQL 特性依赖**：生成列、CHECK、JSON 函数与存储过程的异常处理均按 MySQL 8.0 语法编写；迁移到其他数据库需要改写 DDL、触发器和部分查询，不能直接复用。')
bullet(doc, '**并发覆盖范围**：提交送审与撤回确认这一对竞争用真实重叠请求做了可重复验证；其余操作依靠事务、行锁、唯一约束和状态重检保证，没有对每一种组合做压力测试。')
bullet(doc, '**只登记不执行实验**：平台不调度代码或实验，只登记实验目的、方案、运行使用的版本、参数、环境、起止时间、状态和结果；实验结果的正确性由实际执行的科研人员负责。')
bullet(doc, '**信任边界**：应用账号 srhd_app 只有最小权限，普通业务无法修改/删除历史与已写审计；数据库管理员、操作系统管理员仍可绕过应用直接访问数据库或文件，这属于部署环境的信任边界，不在业务权限模型内。')

h(doc, '10.3  后续可改进方向', 2)
num(doc, '在现有提醒日志之上增加邮件/站内消息通道与催办策略（提高要求），但保持“提醒不改变状态、不能代替确认/提交”的原则。')
num(doc, '把文件存储迁移到对象存储，增加分片、去重、病毒扫描与大文件断点续传；数据库继续只保存元数据与 SHA-256，保证版本可校验。')
num(doc, '为审核、批次详情与审计页增加分页与聚合统计；数据量大时按执行计划补充组合索引，并对慢查询做持续观测。')
num(doc, '将单实例会话替换为外部会话存储，并补充 HTTPS、CSRF 防护、登录限流与敏感操作二次确认，使其满足生产环境要求。')
num(doc, '在时间允许时扩展并发测试组合（例如多个管理员同时审核、多个维护成员同时上传新版本），继续用现有自动化框架做可重复验证。')

# ============================================================ 附录
h(doc, '附录 A  脚本顺序、错误码与验收命令', 1, page_break=True)
h(doc, 'A.1  数据库脚本执行顺序', 2)
p(doc, '交付脚本以 sql/ 目录中的编号前缀表达大致顺序，但权限脚本必须在所有对象与种子之后执行；db:reset 使用下表的固定顺序。01-schema.sql 的 2 个视图与 24 张表同文件创建；02-query.sql 是只读查询，不属于初始化链。')
tab(['顺序', '脚本', '作用', '说明'], [
    ['1', 'sql/01-schema.sql', '建库建表与 2 个视图', '24 张基表、主键/唯一/CHECK/索引、53 个 RESTRICT 外键、生成列'],
    ['2', 'sql/04-trigger.sql', '20 个 P0 规则/审计触发器', '确认与历史防改删、批次冻结、访问申请/授权边界'],
    ['3', 'sql/04-trigger-p1.sql', '9 个 P1 快照冻结触发器', '非 DRAFT 批次禁止增改删论文/材料/实验快照'],
    ['4', 'sql/04-trigger-audit.sql', '3 个审计触发器', '材料新版本、送审创建、受理/通过/退回写 operation_log'],
    ['5', 'sql/03-proc.sql', '1 个存储过程', 'sp_submit_batch_for_review：校验、状态更新、落送审单、异常回滚'],
    ['6', 'sql/05-test.sql', '演示种子数据', '角色、研究所、人员账号、论文/批次/材料/实验/共享演示数据'],
    ['7', 'sql/06-permission.sql', '应用账号与最小权限', 'srhd_app 逐表授权、列级 UPDATE 限制、视图与 EXECUTE；需使用 --force'],
    ['按需', 'sql/02-query.sql', '查询与 EXPLAIN', '以 srhd_app 只读执行：Q1 作者确认明细、Q2 未完成确认、Q3 反向追溯、Q4 总览、Q5 作者待办']
], [1.2, 3.9, 4.4, 6.0], '表 A-1  数据库脚本执行顺序', size=7.8)
p(doc, '重复安装时，先执行 01-schema.sql 清理旧对象；直接重复执行权限脚本可能出现首次 REVOKE 的 1141 提示，这是幂等预期。任何正式初始化都不要在没有确认目标库的情况下运行重置脚本。')

h(doc, 'A.2  业务错误码', 2)
p(doc, '接口错误统一为 {ok:false,error:{code,message}}；触发器/存储过程通过 SQLSTATE 45000 的消息前缀暴露同一业务码，应用侧映射为 E41xx。错误码按处理阶段分为输入、业务条件、权限、状态、版本授权、数据库规则与事务失败。')
tab(['错误码', '含义', '典型场景'], [
    ['E4000', '输入校验失败', '缺少必填项、枚举非法、退回/驳回未填意见、上传超限或缺少文件'],
    ['E4001', '关键业务条件不满足', '作者名单为空、还有作者未确认、批次材料/实验条件不足到无法进入下一状态'],
    ['E4002', '状态冲突或操作条件不足', '未受理就审核、活跃批次期间改作者/材料、重复提交送审、在 IN_REVIEW 撤回'],
    ['E4003', '权限不足或越权', '非本所管理员、非论文负责人、非名单作者代确认、维护成员确认、跨项目访问'],
    ['E4004', '版本类型不符', '论文快照引用非论文稿件版本；实验运行引用非 CODE/RAW_DATA/LOG/RESULT 版本'],
    ['E4005', '版本级授权不满足', '未获批、授权过期、撤销、版本不匹配（同一材料的其他版本同样拒绝）'],
    ['E4010', '登录态失效', '会话过期、服务重启、账号停用或人员离所'],
    ['E4040', '资源不存在', '批次/论文/材料/文件不存在；被删除的草稿批次再次访问'],
    ['E4091', '并发冲突', '批次状态更新影响行数不为 1、锁等待超时或死锁重试失败'],
    ['E41xx', '数据库规则拒绝', 'P0：E4101–E4119；P1 快照冻结：E4130–E4138；访问申请/授权：E4201–E4206'],
    ['E5000', '数据库/事务失败', '存储过程 SQLEXCEPTION（含测试注入的失败）或未归类的数据库异常；事务回滚']
], [1.8, 4.5, 9.2], '表 A-2  业务错误码与典型场景', size=7.8)
p(doc, '对用户应优先展示 message，并附 code 便于演示与排障；前端不向用户展示 SQL 细节或堆栈。日志中的异常堆栈只写入 stderr，便于开发者定位。')

h(doc, 'A.3  验收与文档重建命令', 2)
p(doc, '以下命令在工作区根目录执行；Windows PowerShell 下使用 npm.cmd。HTTP 测试与 SQL 测试都会先重置数据库；文档重建会重新生成 docs 与 figures，运行前确认已保存手工修改。')
code(doc, 'npm.cmd install\nnpm.cmd test                 # 29 项 HTTP 验收，日志 tests/last-run-main.log\nnpm.cmd run test:sql         # 33 项 SQL 验收，日志 tests/last-run-sql.log\nnpm.cmd run db:reset         # 恢复初始 3/4 演示数据\npython build/check_consistency.py   # 35 项交付物一致性检查\npython build/gen_doc_7_report.py    # 重新生成本报告')
p(doc, '最终提交前建议按以下顺序确认：npm.cmd test 与 npm.cmd run test:sql 均全通过；python build/check_consistency.py 为 35/35；最后执行 npm.cmd run db:reset 恢复初始种子，保证现场演示从 3/4 的正确起点开始。若重新运行测试，日志会被覆盖为最新结果，报告第 7 章引用的证据应与最新日志一致。')

# 防止表格行跨页拆分（尤其是大表的续页出现空白行）
for _tbl in doc.tables:
    for _row in _tbl.rows:
        _trPr = _row._tr.get_or_add_trPr()
        if _trPr.find('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}cantSplit') is None:
            _trPr.append(OxmlElement('w:cantSplit'))

doc.save(OUT)
print('generated:', OUT)
