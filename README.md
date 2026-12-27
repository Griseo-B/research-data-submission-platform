# 科研论文原始数据汇交管理平台

数据库系统概论课程大作业 · **最终交付版（V1.0，2026-12）**

面向一个研究所的科研论文原始数据汇交管理平台：支持内部成员、外部作者、维护成员与数据使用者协作，对论文、材料版本、作者确认、批次送审、实验追溯和版本级共享访问进行全流程留痕。数据库使用 MySQL 8.0（InnoDB），应用使用 Node.js 24 + Express 4 + mysql2，前端为原生 HTML/CSS/JS 单页，文件保存在本地文件系统并以 SHA-256 校验。

---

## 一、最终交付物

| 编号 | 内容 | 位置 | 说明 |
| --- | --- | --- | --- |
| D0 | 项目规范与约定 | [docs/00-项目规范与约定.md](docs/00-项目规范与约定.md) | 命名、类型、分层、脚本顺序、权限口径 |
| D1 | 项目任务书 | [docs/01-项目任务书.docx](docs/01-项目任务书.docx) | 目标、功能、角色、进度、分工、验收 |
| D2 | 概念结构设计与 E-R 图 | [docs/02-概念结构设计与ER图.docx](docs/02-概念结构设计与ER图.docx) | 4 张 Chen 记号局部 E-R 图与总体关系图 |
| D3 | 逻辑结构设计 | [docs/03-逻辑结构设计.docx](docs/03-逻辑结构设计.docx) | 关系模式、范式、物理设计、完整性、触发器 |
| D4 | 数据字典 | [docs/03-数据字典.xlsx](docs/03-数据字典.xlsx) | 6 个工作表：表/字段/约束/视图/取值域 |
| D5 | 功能界面设计说明 | [docs/04-功能界面设计说明.docx](docs/04-功能界面设计说明.docx) | 12 个界面（含登录与 11 个业务页）的设计与原型截图 |
| D6 | 界面原型 | [prototype/index.html](prototype/index.html) | 单文件可点击设计原型（最终运行版见 app/public） |
| D7 | 阶段性汇报 PPT | [docs/05-阶段性汇报.pptx](docs/05-阶段性汇报.pptx) | 13 页 |
| D8 | 建库脚本 | [sql/01-schema.sql](sql/01-schema.sql) | 24 张表 / 205 个字段 / 53 个外键 / 28 个 CHECK / 2 个视图 |
| D9 | 查询、存储过程、触发器、测试、权限脚本 | [sql/](sql/) | 02 查询与 EXPLAIN、03 存储过程、04 三类触发器、05 种子数据、06 权限 |
| D10 | 应用程序源码 | [app/](app/) + [public/](public/) | Express + mysql2 三层后端、原生单页前端、上传与下载 |
| D11 | 测试材料 | [tests/](tests/) | 29 项 HTTP 验收 + 33 项 SQL 测试，含可重复并发测试 |
| D12 | 部署说明 | [docs/06-部署说明.md](docs/06-部署说明.md) | 环境、初始化、启动、账号、存储、测试、故障排查 |
| D13 | 项目报告 | [docs/07-项目报告.docx](docs/07-项目报告.docx) | 需求、角色权限、状态流转、E-R、关系模式、数据字典、规范化、SQL 编程、测试、分工 |

数据库规模：24 张基表、205 个字段、53 个外键（全部 ON DELETE/UPDATE RESTRICT）、28 个 CHECK、21 个唯一约束、2 个视图、1 个存储过程、32 个触发器（20 个 P0 + 9 个 P1 + 3 个审计触发器）。界面设计文档给出 12 个界面；最终运行版在保持全流程能力的基础上额外补齐 UI-12“人员与账号管理”。

---

## 二、快速开始

环境要求：MySQL 8.0.16+（建议 8.0.45）、Node.js 24.x、mysql 命令行客户端、现代浏览器。Windows PowerShell 下请用 `npm.cmd`（不要用被执行策略拦截的 npm.ps1）。详细步骤见 [docs/06-部署说明.md](docs/06-部署说明.md)。

```powershell
# 1. 安装依赖
npm.cmd install

# 2. 按本机环境编辑 .env（复制 .env.example，或在已有 .env 上修改）
#    最少需要：应用端口、MySQL 地址/端口/库名、srhd_app 口令、root 管理员账号

# 3. 重置并初始化数据库（会清空 paper_submission 与 storage/uploads）
npm.cmd run db:reset

# 4. 启动
npm.cmd start
```

启动后访问 `http://127.0.0.1:3000`。本机验收使用独立的 3307 实例，.env 已按其配置；其他机器请使用自己的 MySQL 实例并修改 `SRHD_DB_PORT`。

`db:reset` 是破坏性操作，仅用于测试/演示环境；它按依赖顺序执行：
`01-schema → 04-trigger → 04-trigger-p1 → 04-trigger-audit → 03-proc → 05-test → 06-permission`。
其中 06 脚本必须用 shell 重定向并加 `--force`，首次执行 REVOKE 报 1141 属于预期。不要对生产库使用 05 的演示种子和 db:reset。

---

## 三、演示账号与初始状态

全部演示账号初始口令：`Srhd#2026`。

| 登录名 | 人员 | 有效角色 | 演示用途 |
| --- | --- | --- | --- |
| admin | 赵敏 | INSTITUTE_ADMIN | 人员/账号维护、受理审核、共享审批、操作审计 |
| limingyuan | 李明远 | PAPER_OWNER、CO_AUTHOR | 论文 1 负责人、第 1 作者/通讯作者 |
| zhangqian | 张倩 | CO_AUTHOR | 论文 1 第 2 作者 |
| chenhao | 陈浩 | PAPER_OWNER、CO_AUTHOR | 论文 1 第 3 作者；同时是对照项目论文 2 负责人 |
| zhouwenbin | 周文彬 | CO_AUTHOR | 论文 1 第 4 作者、外单位作者；种子批次未确认 |
| wangxiao | 王晓 | DATA_USER | 非作者的数据使用者，用于版本申请与越权下载验证 |
| liuqiang | 刘强 | MAINTAINER | 论文 1 维护成员（scope=ALL） |

初始种子状态（重置后）：

- 1 个研究所：科研数据汇交示范研究所（INST-DEMO）。
- 论文 1（负责人李明远，public_level=INSTITUTE）：4 位作者，李明远第 1 且通讯，周文彬为外单位作者；8 项材料 V1（论文初稿、代码、原始数据、数据字典、配置、日志、结果、环境说明）。
- 批次 1：PENDING_AUTHORS；4 位作者中 3 位已确认，周文彬未确认；初始待办中可看到 3/4。
- 实验 run1：软件环境故意写成 “Ubuntu 22.04 / Python 3.11.8”，缺少关键软件版本（PyTorch/CUDA），供管理员在审核中退回。
- 论文 2：public_level=PROJECT，作为“访问其他项目”的对照项目。
- 第 6 步的未公开受限版本：代码 V2（version 9）、原始数据 V2（version 10）；第 4 步要上传的 `demo-files/README-env-v2.txt` 已准备好。

界面覆盖：登录与个人待办、人员与账号管理（UI-12）、论文及材料详情、作者确认、管理员审核看板、实验追溯、共享申请与审批、归档查看、操作审计；对应 docs/04 的 12 个界面设计与实现中的 UI-12。

---

## 四、主流程演示路径（对应任务书 6 步）

1. 以 `admin` 登录，查看人员、账号、角色与研究所；以 `limingyuan` 登录，论文 1 已有 4 位作者、8 项材料与 run1。
2. 当前批次 1 为 PENDING_AUTHORS、3/4；负责人不能提交（E4001），管理员不能受理/审核（E4002），非名单人员不能代确认（E4003）。
3. 以 `zhouwenbin` 确认后进入 AUTHORS_CONFIRMED（4/4）；负责人提交送审 → PENDING_REVIEW；管理员受理 → IN_REVIEW。
4. 管理员因环境说明缺少关键软件版本填写意见退回（REJECT）；负责人上传 `README-env-v2.txt` 作为环境说明 V2（version 13）。
5. 负责人新建批次 2：冻结当前论文、作者名单和最新材料版本；4 位作者重新确认 → 提交 → 管理员受理 → 批准归档。批次 1 仍可查当时的 V1 快照、8 项材料、确认历史与审核结论。
6. 以 `wangxiao` 申请原始数据 V2（version 10），管理员 approve 后只能下载该版本；下载原始数据 V1、后来新增的 V3、其他项目版本均被拒；从结果文件可反查 run1 → 实际代码/数据/日志版本、参数、硬件/软件环境与日志。撤销授权后再次下载被拒。

以上路径中的每一步都有自动化断言覆盖，见 [tests/README.md](tests/README.md) 与 [tests/last-run-main.log](tests/last-run-main.log)。

---

## 五、系统实现概览

### 5.1 架构

```text
浏览器（原生 HTML/CSS/JS 单页）
        │ fetch + HttpOnly Cookie
        ▼
routes/        参数解析、会话入口、上传、响应
        │
services/      权限、业务规则、事务边界、并发控制
        │
dao/           参数化 SQL、结果映射
        │
MySQL 8.0 (InnoDB)   +   storage/ 文件系统（storage_key + SHA-256）
```

- 后端目录：app/routes/index.js、app/services/*.js、app/dao/*.js；认证 app/auth.js，权限单一表达式 app/access.js，事务/连接 app/db.js，错误码 app/errors.js。
- 服务端在敏感写操作中使用事务与批次行锁；提交送审调用数据库存储过程 `sp_submit_batch_for_review`，由过程自己开启事务、加锁、校验、插入送审单并更新状态。
- 所有业务写事务都会设置会话变量 `@srhd_actor_account_id`，触发器据此写入操作日志；每个请求都会重新加载账号与人员状态，账号停用或人员离所后旧会话立即失效。
- 文件存入 storage/uploads，由 multer 限 20 MB；数据库只保存 version_id、storage_key、sha256、size、format 等元数据；下载接口现场校验论文发现权限与版本级授权，不用静态直链。

### 5.2 权限与访问控制

- 5 类角色：INSTITUTE_ADMIN / PAPER_OWNER / CO_AUTHOR / MAINTAINER / DATA_USER；管理员权限限本所，负责人既要是论文负责人又要有有效 PAPER_OWNER 角色，维护成员必须有有效 MAINTAINER 角色和未撤销的 paper_maintainer 记录。
- 作者确认只以批次作者快照 `batch_author` 为准，必须是本人登录；请求体即使携带其他 person_id 也不会被采用。
- 论文公开级别：PUBLIC 任意登录用户可见；INSTITUTE 同所可见；PROJECT 的成员为负责人 + 当前作者 + 有效维护成员；PRIVATE 无普通受众。版本级 access_grant 构成“指定人员”授权，被授权人只能看到并下载被授权的版本；不继承其他版本或后续版本。
- 版本下载：负责人、同所管理员可下载本论文/本所全部版本；普通受众只能下载 PUBLIC 版本，RESTRICTED 版本必须有本版本有效授权；仅凭版本授权可见论文的用户不能看到其他材料、作者名单、批次或实验元数据。
- 只有有效 DATA_USER 才能提交共享申请；只能申请 RESTRICTED 版本；审批由同所管理员完成；access_request 与 access_grant 均由 P0 触发器守卫，服务层再校验状态与所属研究所。

### 5.3 数据库关键约束与编程对象

- 一论文同时只允许一个未结束批次：生成列 `active_paper_id` + UNIQUE；同论文批次序号唯一（paper_id + batch_no）。
- 作者不重复、作者顺序不重复；同材料版本号唯一；storage_key 唯一；sha256 用于完整性校验。
- 确认记录通过复合外键对应 `batch_author`；`author_confirmation` 没有 PENDING 行，未确认为“无记录”，视图用 COALESCE 汇总。
- 业务历史不删除、不覆盖：确认历史与操作日志由 P0 触发器禁止 UPDATE/DELETE；author_confirmation 禁止 DELETE；批次、材料、确认、送审、授权均追加或版本化。
- 20 个 P0 触发器守住关键路径（确认审计、名单不可改、确认与批次闭合字段、公开版本禁止申请、授权必须来自 APPROVED 申请等）；9 个 P1 触发器冻结非 DRAFT 批次的快照/材料/实验；3 个独立审计触发器覆盖材料新版本、送审单创建、受理与审核结论。
- 2 个视图：v_submission_overview（论文当前未结束批次、确认人数/总人数、审核状态、最近更新）、v_batch_confirmation_progress（批次确认进度）。3 类代表查询：作者确认明细、研究所未完成确认论文、实验结果反向追溯；见 sql/02-query.sql 及 EXPLAIN。

---

## 六、测试与一致性

| 命令 | 覆盖 | 最近结果 |
| --- | --- | --- |
| npm.cmd test | 主流程 6 步、A–G 异常/并发、权限边界、重复操作、中途失败回滚、版本级授权、审计 | 29/29 通过 |
| npm.cmd run test:sql | 24 表 / 2 视图 / 53 外键全 RESTRICT / 28 CHECK / 32 触发器 / 存储过程 / 应用权限 / 02 查询 / EXPLAIN | 33/33 通过 |
| python build/check_consistency.py | 模型数量、既有文档表格数、数据字典、PPT、原型、README 关键词等 35 项 | 35/35 通过 |

并发测试可重复：使用临时 MyISAM 标记表 + root 触发器在关键 DML 内 `DO SLEEP(1)` 拉长持锁窗口，直到轮询到标记后再发起竞争请求；测试结束清理临时对象。E 场景验证了“撤回先完成 → 提交被拒（E4001）”与“提交先完成 → 撤回被拒（E4002）”。F 场景通过临时 BEFORE INSERT 触发器注入失败，确认事务整体回滚且不残留送审单。测试说明和上次日志见 tests/README.md、tests/last-run-main.log、tests/last-run-sql.log。

---

## 七、目录结构

```text
.
├─ app/                    Express 后端（routes / services / dao / auth / access / db / errors）
├─ public/                 运行时前端（index.html / styles.css / app.js）
├─ sql/                    01-schema、02-query、03-proc、04-trigger(-p1/-audit)、05-test、06-permission
├─ scripts/                reset-db.js、seed-files.js
├─ tests/                  run-tests.js、run-sql-tests.js、README.md、最近两次日志
├─ storage/                seed/（种子文件）与 uploads/（运行时上传）
├─ demo-files/             第 4 步用环境说明 V2 文件
├─ docs/                   00～07 文档、数据字典、阶段性 PPT
├─ figures/                E-R 局部图、总体关系图、状态机、架构图
├─ prototype/              设计原型（最终运行版在 public/）
├─ build/                  文档/DDL/图表生成脚本与一致性闸门
├─ package.json            npm 脚本与依赖
├─ .env.example            环境变量示例
└─ README.md               本文件
```

---

## 八、文档重建（可选）

所有文档的“单一事实来源”是 build/spec_model.py（24 表 / 205 字段 / 53 外键 / 28 CHECK / 2 视图）。修改模型后可重新生成 DDL、图、文档、PPT 与项目报告：

```powershell
python build/gen_ddl.py
python build/gen_doc_7_report.py
python build/check_consistency.py
# 或按 build.ps1 的全量流程重建（需要 python-docx、python-pptx、openpyxl、Pillow）
```

生成文档使用与既有交付文档一致的 A4 版式、字体、图表编号与一致性校验；docs/06 为部署说明，docs/07 为最终项目报告。

---

## 九、分工与答辩

分工沿用 [docs/01-项目任务书.docx](docs/01-项目任务书.docx) 表 7-1（任务书未记录真实姓名，可用课程组队表替换）：

| 成员 | 负责内容 | 对应交付 |
| --- | --- | --- |
| 成员一（组长） | 数据建模：A/B/C 表、E-R、逻辑结构、索引约束、数据字典、批次快照设计 | docs/00、docs/02、docs/03、docs/03-数据字典、sql/01 |
| 成员二 | 服务与事务：D/E 表、后端状态机、提交送审事务、并发、存储过程、触发器、共享授权 | app/、sql/03、sql/04-*、sql/06 |
| 成员三 | 前端与交互：F 表、全部页面、原型、登录/权限入口、下载鉴权 | public/、prototype/、docs/04 |
| 成员四 | 测试与文档：测试材料、部署说明、报告统稿、7 类异常/并发验证、PPT | tests/、docs/06、docs/07、docs/05 |

项目报告 [docs/07-项目报告.docx](docs/07-项目报告.docx) 第 7 章给出主流程 6 步与 A–G 各类异常的前置数据、操作步骤、预期结果与实际结果；第 9 章给出演示路径与逐项答辩要点。

---

## 十、口径与边界说明

1. **PROJECT 项目成员口径**：负责人 + 当前作者 + 未撤销且持有有效 MAINTAINER 角色的维护成员；docs/00 与报告均已同步。此前“因项目成员表未建而 fail-closed”的阶段口径已废弃。
2. **版本级授权不继承**：access_grant 精确到 version_id，内容更新只产生新版本；旧授权不自动覆盖新版本。公开版本无需申请（E4201）。
3. **负责人/管理员直通**：负责人与同所管理员可管理/审核本公司论文全部版本；其他角色（包括作者与维护成员）访问 RESTRICTED 版本也必须持有该版本有效授权。这是课程实现中明确的角色边界。
4. **IN_REVIEW 后不可由负责人撤回**：必须由管理员退回；PENDING_REVIEW 时负责人整体撤回，送审单保留原 SUBMITTED 历史，批次终止后不可再受理，不伪造审核结论。
5. **单实例本地部署**：会话在进程内存，重启即失效；文件在本地文件系统；无 Redis/对象存储/病毒扫描。生产化改造建议见 docs/06 第 10 节。
6. **文档不使用自动目录**：与既有 docs/00～04 保持同一约定，章节编号即导航，避免自动目录页码漂移。

---

## 十一、尚未完成事项（提交前收尾清单）

截至 2026-12-28，以下事项尚未收尾；已实现的基础功能与自动化验收结果不受影响（29/29、33/33、35/35），提交前应按课程组队表和最终提交要求处理。

| 事项 | 当前状态 | 具体说明与处理建议 |
| --- | --- | --- |
| 成员真实信息 | **待补** | 项目报告封面与第 9 章、[docs/01-项目任务书.docx](docs/01-项目任务书.docx) 以及本文件第九节分工表仍使用“成员一～成员四”占位；需按课程组队表填入真实姓名、学号等成员信息。 |
| 阶段材料与最终实现一致 | **待定** | [docs/04-功能界面设计说明.docx](docs/04-功能界面设计说明.docx) 与 [prototype/index.html](prototype/index.html) 仍是阶段版，覆盖 12 个界面（含登录），未包含最终运行版的 UI-12“人员与账号管理”和站内提醒；[docs/05-阶段性汇报.pptx](docs/05-阶段性汇报.pptx) 是 13 页阶段性汇报，未覆盖最终的存储过程、32 个触发器与 29/33/35 验收结果。若这些材料随最终成果提交，应更新；若仅作阶段留档，应在答辩时说明。 |
| 课程平台提交包 | **未完成** | 尚未生成最终 ZIP 提交包，也未上传到课程平台；提交前需按课程要求打包项目报告、数据库脚本、应用源码、测试材料、部署说明与演示分工说明。 |
| 提高要求 | **未实现** | 邮件邀请、邮件提醒与催办策略等提高项未实现（当前只有站内提醒）；基础要求已全部覆盖，执行范围为“基础做充分”，提高项不替代基础功能。[项目报告](docs/07-项目报告.docx) 第 10.2/10.3 节给出了边界与改进说明。 |
