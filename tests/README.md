# 测试材料说明

本目录是“科研论文原始数据汇交管理平台”的可重复测试材料，对应 docs/07-项目报告.docx 第 7 章和 docs/06-部署说明.md 第 8 节。

## 1. 文件

| 文件 | 作用 |
| --- | --- |
| run-tests.js | 验收主测试：重置数据库 → 在随机端口启动真实 Express 服务 → 用 Cookie 登录 7 个账号 → 通过真实 HTTP/FormData 执行 29 项检查 |
| run-sql-tests.js | 数据库对象与 SQL 测试：数据库对象计数、32 个触发器、P0 只追加、存储过程、应用账号权限、02 查询与 EXPLAIN，共 33 项 |
| last-run-main.log | 最近一次 npm.cmd test 的完整输出（29/29 通过） |
| last-run-sql.log | 最近一次 npm.cmd run test:sql 的完整输出（33/33 通过） |

测试入口是 package.json：

```powershell
npm.cmd test          # 29 项 HTTP/业务验收，测试前自动重置数据库
npm.cmd run test:sql  # 33 项 SQL 对象/约束/存储过程/查询检查
```

## 2. 测试前置与夹具

- 运行前调用 scripts/reset-db.js：DROP/CREATE paper_submission，依次安装建表、P0/P1 触发器、审计触发器、存储过程、05-test 演示数据和最小权限。
- 主测试使用 Node 24 的 fetch/FormData/Blob；服务由用例进程内启动，端口为随机空闲端口，不依赖 3000 端口上是否有开发服务。
- 登录Cookie 为 HttpOnly 的 srhd_session，每个客户端对象独立保存，不混用身份。
- 种子文件由 scripts/seed-files.js 写入 storage/；上传 README V2、RAW_DATA V3 使用真实的 multipart POST，并把响应中的 SHA-256 与本地文件比对。
- 并发用例临时以数据库管理员身份创建触发器与 MyISAM 标记表，用 DO SLEEP(1) 拉长持锁窗口；测试在 finally 中删除触发器与标记表，并在主流程结束时兜底清理。

## 3. 覆盖范围与实际结果（2026-12-28）

主流程 6 步与 7 类异常/并发均已覆盖，详细的前置数据、操作步骤、预期结果与实际结果见 docs/07-项目报告.docx 第 7 章和 last-run-main.log，摘要如下：

| 场景 | 结果摘要 |
| --- | --- |
| 初始种子 | batch1=PENDING_AUTHORS；4 位作者、3 位已确认，周文彬未确认；批次材料 8 项，论文快照版本 1 |
| A 未满足前置条件 | 3/4 时负责人提交返回 E4001；未送审时管理员受理/审核返回 E4002，负责人受理/审核返回 E4003；管理员代确认返回 E4003 |
| A 空作者名单 | 空作者名单建批次、保存作者均返回 E4001，不生成批次 |
| B 变更冻结内容 | 活跃批次期间修改作者/论文返回 E4002；批内新版本不自动进入批次；作者变更后可新建 batch3（DRAFT） |
| C 越权与跨项目 | 非名单人员（含携带他人 person_id）确认返回 E4003；非负责人建批次 E4003；跨项目论文/文件 E4003/E4005 |
| D 重复操作 | 重复确认确认历史 3→3；重复提交返回 E4002，送审单计数保持 1 |
| E 并发（撤回确认 vs 提交） | 撤回先结束时提交返回 E4001；提交先结束时撤回返回 E4002；未出现条件不满足仍送审 |
| F 事务中途失败 | 注入 BEFORE INSERT 触发器 SIGNAL；提交返回 E5000，batch2 保持 AUTHORS_CONFIRMED、submission 计数 0 |
| G 版本级授权 | 申请受限 version10 获批后可下载且 SHA-256 一致；version3 与后来新增的 RAW_DATA V3 均 E4005；其他项目 version12 E4003；撤销授权后 E4005；公开版本申请 E4201 |
| 主流程 | 周文彬确认 → 4/4；提交 → 管理员受理 → 因缺少关键软件版本退回；上传 README V2（version13）→ batch2 重新确认、提交、受理、归档；batch1 仍保留 V1 快照、8 项材料与 4 条确认历史 |
| 审计 | MATERIAL_VERSION_CREATE、AUTHOR_CONFIRM、SUBMISSION_CREATE、SUBMISSION_ACCEPT、SUBMISSION_APPROVE/REJECT、BATCH_STATUS 均可在 operation_log 查到 |

SQL 测试实际结果：基表 24、视图 2、存储过程 1、外键 53（全部 RESTRICT）、CHECK 28、角色 5、触发器 32（20 P0 + 9 P1 + 3 审计）；应用账号不能 UPDATE material_version（1142）；操作日志禁止 UPDATE（E4102）、确认历史禁止 DELETE（E4101）、author_confirmation 禁止 DELETE（E4103）；存储过程对 3/4 批次返回 E4001 且不生成送审单，管理员调用返回 E4003；02-query.sql 可由应用账号只读执行；两条 EXPLAIN 均走索引：
- 作者待办：batch_author ref(idx_batch_author_person_id) → batch eq_ref(PRIMARY) → paper eq_ref(PRIMARY)
- 结果反向追溯：experiment_result ref(idx_experiment_result_result_version_id) → run eq_ref(PRIMARY) → code_version/data_version eq_ref(PRIMARY)

## 4. 说明

1. F 用例故意触发 SQLSTATE 45000 与 HTTP 500，服务端会向 stderr 输出预期异常堆栈；日志中出现的 TestInjection 栈属于预期证据，用例仍为 PASS，最终汇总 29/29。
2. 主测试会留下测试后的业务状态；需要演示初始 3/4 状态时运行 npm.cmd run db:reset。
3. SQL 测试同样会重建数据库并写入初始种子；全部测试都不应在生产库运行。
4. 并发测试依赖 MySQL 管理员权限创建临时触发器与 MyISAM 表；若需要更长时间窗口，可调整测试中的 SLEEP 与 waitForMarker，但不要把这类测试触发器带到演示库。
