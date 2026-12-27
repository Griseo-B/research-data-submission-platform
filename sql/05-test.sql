-- =============================================================================
-- 科研论文原始数据汇交管理平台  05 演示数据 / 测试前置数据
-- 依赖：sql/01-schema.sql、04-trigger.sql、04-trigger-p1.sql、04-trigger-audit.sql
-- 目标：MySQL 8.0.45
-- 警告：本脚本会清空全部业务数据（保留 role 参考数据），仅可用于开发/测试/演示库。
-- 执行：mysql --default-character-set=utf8mb4 -u root -p paper_submission < 05-test.sql
--
-- 演示账号（统一口令 Srhd#2026，bcrypt 散列见 account 插入）：
--   admin       赵敏   INSTITUTE_ADMIN
--   limingyuan  李明远 PAPER_OWNER + CO_AUTHOR（论文1负责人、第1作者/通讯作者）
--   zhangqian   张倩   CO_AUTHOR（论文1第2作者）
--   chenhao     陈浩   PAPER_OWNER + CO_AUTHOR（论文1第3作者，论文2负责人）
--   zhouwenbin  周文彬 CO_AUTHOR（论文1第4作者，EXTERNAL，本批次尚未确认）
--   wangxiao    王晓   DATA_USER（非作者）
--   liuqiang    刘强   MAINTAINER（论文1维护成员）
--
-- 初始进度：paper1 第一批次 3/4 已确认；paper2 为越权对照项目。
-- 种子文件由 scripts/seed-files.js 写入 storage/，sha256 与本脚本一致。
-- =============================================================================
SET NAMES utf8mb4;

-- ---------- 0. 清空业务数据（不清理 role） --------------------------------------
SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE operation_log;
TRUNCATE TABLE confirmation_history;
TRUNCATE TABLE author_confirmation;
TRUNCATE TABLE batch_experiment;
TRUNCATE TABLE batch_material;
TRUNCATE TABLE batch_author;
TRUNCATE TABLE batch_paper_snapshot;
TRUNCATE TABLE access_grant;
TRUNCATE TABLE access_request;
TRUNCATE TABLE submission;
TRUNCATE TABLE submission_batch;
TRUNCATE TABLE experiment_result;
TRUNCATE TABLE experiment_run;
TRUNCATE TABLE experiment;
TRUNCATE TABLE material_version;
TRUNCATE TABLE material;
TRUNCATE TABLE paper_maintainer;
TRUNCATE TABLE paper_author;
TRUNCATE TABLE paper;
TRUNCATE TABLE person_role;
TRUNCATE TABLE account;
TRUNCATE TABLE person;
TRUNCATE TABLE institute;
SET FOREIGN_KEY_CHECKS = 1;

-- 保证五类角色参考数据存在（01-schema 已插入，重复执行时幂等）
INSERT IGNORE INTO role (role_code, role_name, description) VALUES
  ('INSTITUTE_ADMIN', '研究所管理员', '维护本所人员与账号；受理批次并作出通过/退回；审批材料访问申请'),
  ('PAPER_OWNER', '论文负责人', '维护本人负责的论文、作者名单与材料；发起确认、提交审核'),
  ('CO_AUTHOR', '共同作者', '查看本人所属批次；以本人身份确认、撤回确认或提出异议'),
  ('MAINTAINER', '授权维护成员', '在负责人授予的范围内维护草稿、上传材料或登记实验'),
  ('DATA_USER', '数据使用者', '查看公开或已授权材料，申请受限材料并按授权范围下载');

START TRANSACTION;

-- ---------- 1. 研究所与人员 ----------------------------------------------------
INSERT INTO institute (institute_id, code, name, intro, status, created_at, updated_at)
VALUES (1, 'INST-DEMO', '科研数据汇交示范研究所',
        '用于数据库大作业演示的科研论文原始数据汇交管理平台示范研究所',
        'ACTIVE', '2026-12-01 09:00:00', '2026-12-01 09:00:00');

INSERT INTO person (person_id, institute_id, staff_no, name, person_type, title, email, phone, join_date, leave_date, status) VALUES
  (1, 1, 'P0001', '赵敏', 'INTERNAL', '研究员/所长', 'zhaomin@demo.example', '13800000001', '2018-01-01', NULL, 'ACTIVE'),
  (2, 1, 'P0002', '李明远', 'INTERNAL', '副研究员', 'limingyuan@demo.example', '13800000002', '2019-03-01', NULL, 'ACTIVE'),
  (3, 1, 'P0003', '张倩', 'INTERNAL', '助理研究员', 'zhangqian@demo.example', '13800000003', '2021-09-01', NULL, 'ACTIVE'),
  (4, 1, 'P0004', '陈浩', 'INTERNAL', '副研究员', 'chenhao@demo.example', '13800000004', '2020-07-01', NULL, 'ACTIVE'),
  (5, 1, 'E0001', '周文彬', 'EXTERNAL', '教授', 'zhouwenbin@partner.example', '13800000005', '2026-12-01', NULL, 'ACTIVE'),
  (6, 1, 'P0005', '王晓', 'INTERNAL', '数据工程师', 'wangxiao@demo.example', '13800000006', '2022-04-01', NULL, 'ACTIVE'),
  (7, 1, 'P0006', '刘强', 'INTERNAL', '工程师', 'liuqiang@demo.example', '13800000007', '2023-02-01', NULL, 'ACTIVE');

UPDATE institute SET leader_person_id = 1 WHERE institute_id = 1;

-- ---------- 2. 账号（统一口令 Srhd#2026） ----------------------------------------
INSERT INTO account (account_id, person_id, login_name, password_hash, status, last_login_at) VALUES
  (1, 1, 'admin', '$2b$10$yc20opEXTP3wV7pK8ETzsOM926wEpy4YqtH3Bpot5YMD08eq1RM0.', 'ENABLED', '2026-12-27 08:30:00'),
  (2, 2, 'limingyuan', '$2b$10$E2k52oQ5cPyoA6p/VTvUTuiADRqPThAzl4MpilqnkqUtnAVWqAuea', 'ENABLED', '2026-12-27 08:31:00'),
  (3, 3, 'zhangqian', '$2b$10$mawwHFBLiQVO09XMm2rzeO5/ByLMO1huywLEHmVkSK4ju5zFT5Diq', 'ENABLED', '2026-12-27 08:32:00'),
  (4, 4, 'chenhao', '$2b$10$q.pGCZgBcUxwrsvab6jUEuM.31k90jjudIxTug4KFaijKUhZL4ZiK', 'ENABLED', '2026-12-27 08:33:00'),
  (5, 5, 'zhouwenbin', '$2b$10$C8Ycl8rUI8YikaFzz7k5ue3KgfZtRqBrIuNxCBoge3hOslqQ82XJy', 'ENABLED', '2026-12-27 08:34:00'),
  (6, 6, 'wangxiao', '$2b$10$r0YRuFF9gnh63w0jYIeZUuWbigHcLx5bJ/Aa/b7FztD5WMsBHJ4xW', 'ENABLED', '2026-12-27 08:35:00'),
  (7, 7, 'liuqiang', '$2b$10$eFWWsgeZzYO4EhKKsFEoIebkxQ/pFsAVV54kxqiV.j4Qm.m5nP0uO', 'ENABLED', '2026-12-27 08:36:00');

-- ---------- 3. 角色分配 --------------------------------------------------------
INSERT INTO person_role (person_id, role_code, institute_id, granted_by_person_id, granted_at) VALUES
  (1, 'INSTITUTE_ADMIN', 1, 1, '2026-12-01 09:00:00'),
  (2, 'PAPER_OWNER', 1, 1, '2026-12-01 09:10:00'),
  (2, 'CO_AUTHOR', 1, 1, '2026-12-01 09:10:00'),
  (3, 'CO_AUTHOR', 1, 1, '2026-12-01 09:11:00'),
  (4, 'PAPER_OWNER', 1, 1, '2026-12-01 09:12:00'),
  (4, 'CO_AUTHOR', 1, 1, '2026-12-01 09:12:00'),
  (5, 'CO_AUTHOR', 1, 1, '2026-12-01 09:13:00'),
  (6, 'DATA_USER', 1, 1, '2026-12-01 09:14:00'),
  (7, 'MAINTAINER', 1, 1, '2026-12-01 09:15:00');

-- ---------- 4. 论文、作者、维护成员 ----------------------------------------------
INSERT INTO paper (paper_id, institute_id, owner_person_id, title, abstract, keywords, research_field, venue, submission_status, doi, public_level, created_at, updated_at) VALUES
  (1, 1, 2, '基于多模态时序建模的科研数据质量评估方法',
   '研究科研论文原始数据的多模态时序建模与质量评估方法，并给出可复现的实验设置。',
   '科研数据；质量评估；多模态；时序建模', '计算机科学与数据科学', '《数据科学前沿》投稿稿', 'DRAFT', NULL, 'INSTITUTE',
   '2026-12-15 09:00:00', '2026-12-20 09:00:00'),
  (2, 1, 4, '对照项目：面向科研数据共享的访问控制研究',
   '用于验证项目成员访问、版本级授权与越权拒绝的对照论文项目。',
   '访问控制；数据共享；版本授权', '信息安全', '内部研究项目', 'DRAFT', NULL, 'PROJECT',
   '2026-12-16 09:00:00', '2026-12-16 09:00:00');

INSERT INTO paper_author (paper_id, person_id, author_order, is_corresponding, affiliation, author_type) VALUES
  (1, 2, 1, 1, '科研数据汇交示范研究所', 'INTERNAL'),
  (1, 3, 2, 0, '科研数据汇交示范研究所', 'INTERNAL'),
  (1, 4, 3, 0, '科研数据汇交示范研究所', 'INTERNAL'),
  (1, 5, 4, 0, '外部合作大学计算机学院', 'EXTERNAL'),
  (2, 4, 1, 1, '科研数据汇交示范研究所', 'INTERNAL');

INSERT INTO paper_maintainer (paper_id, person_id, scope, granted_by_person_id, granted_at) VALUES
  (1, 7, 'ALL', 2, '2026-12-17 10:00:00');

-- ---------- 5. 材料与版本 ------------------------------------------------------
INSERT INTO material (material_id, paper_id, material_type, name, description, created_by_person_id, created_at) VALUES
  (1, 1, 'PAPER_DRAFT', '论文初稿', '论文 V1 文本', 2, '2026-12-18 08:30:00'),
  (2, 1, 'CODE', '实验代码', '多模态实验代码（可多版本）', 2, '2026-12-18 08:31:00'),
  (3, 1, 'RAW_DATA', '原始数据', '实验原始数据（可多版本）', 2, '2026-12-18 08:32:00'),
  (4, 1, 'DATA_DICT', '数据字典', '原始数据字段字典', 2, '2026-12-18 08:33:00'),
  (5, 1, 'CONFIG', '实验配置', '实验运行配置文件', 2, '2026-12-18 08:34:00'),
  (6, 1, 'LOG', '运行日志', '实验运行日志', 2, '2026-12-18 08:35:00'),
  (7, 1, 'RESULT', '实验结果', '实验指标与图表数据', 2, '2026-12-18 08:36:00'),
  (8, 1, 'README', '环境与说明', '论文与实验环境说明（可补充）', 2, '2026-12-18 08:37:00'),
  (9, 2, 'PAPER_DRAFT', '对照论文初稿', '对照项目论文文本', 4, '2026-12-18 08:38:00'),
  (10, 2, 'RAW_DATA', '对照原始数据', '对照项目受限数据', 4, '2026-12-18 08:39:00');

INSERT INTO material_version
  (version_id, material_id, version_no, file_name, file_format, file_size, storage_key, sha256, uploader_person_id, uploaded_at, change_note, access_level) VALUES
  (1, 1, 1, 'paper-draft-v1.txt', 'TXT', 339, 'seed/paper1/paper-draft-v1.txt',
   '8ad2bf3e2d21b2cfc06e48da11956acdfe3eea09a083fecf26d5abdb66f3dffd', 2, '2026-12-18 09:00:00', '初始论文稿', 'RESTRICTED'),
  (2, 2, 1, 'code-v1.py', 'PY', 157, 'seed/paper1/code-v1.py',
   '612460583ac1ec00e99872ebfb4edb64ecd6f1e1330840204298958cda3ca31f', 2, '2026-12-18 09:01:00', '实验代码初始版本', 'RESTRICTED'),
  (3, 3, 1, 'raw-data-v1.csv', 'CSV', 85, 'seed/paper1/raw-data-v1.csv',
   '245a85850396429ef9e6d7125611d5c2f32b4ac1edabd60da659090ef6294449', 2, '2026-12-18 09:02:00', '原始数据初始版本', 'RESTRICTED'),
  (4, 4, 1, 'data-dict-v1.md', 'MD', 192, 'seed/paper1/data-dict-v1.md',
   '1be93cf8c73014a38ac8e603316e05a705856fb67a1632b60300def8917774f1', 2, '2026-12-18 09:03:00', '数据字典初始版本', 'PUBLIC'),
  (5, 5, 1, 'config-v1.yaml', 'YAML', 73, 'seed/paper1/config-v1.yaml',
   '98d53cf9c01b0820870e0fdfc5aaa5e150b00c9e3f52d9cced5dce7dcabbc426', 2, '2026-12-18 09:04:00', '实验配置初始版本', 'PUBLIC'),
  (6, 6, 1, 'log-v1.log', 'LOG', 164, 'seed/paper1/log-v1.log',
   '46b495795005c9d35c46be5582da20823f2ac71bbf0df819e8beef80c3036d1e', 2, '2026-12-18 09:05:00', '实验运行日志初始版本', 'RESTRICTED'),
  (7, 7, 1, 'result-v1.csv', 'CSV', 47, 'seed/paper1/result-v1.csv',
   '59eafed3d48ab287e0a8a763dac0443b6e2b86bb2defd80c3f94484f7199748d', 2, '2026-12-18 09:06:00', '实验结果初始版本', 'PUBLIC'),
  (8, 8, 1, 'readme-v1.txt', 'TXT', 144, 'seed/paper1/readme-v1.txt',
   '273713b25ee221b223640f2cc7b4733ace512329156dc47bb4c00381aaad6d35', 2, '2026-12-18 09:07:00', '环境说明初始版本（关键软件版本待补充）', 'PUBLIC'),
  (9, 2, 2, 'code-v2.py', 'PY', 224, 'seed/paper1/code-v2.py',
   'e14eb44caae05b2d2201d0fa993c50365ae012cb84df9c47b808933a1efd0770', 7, '2026-12-21 10:00:00', '维护成员补充第二版实现，尚未进入任何批次', 'RESTRICTED'),
  (10, 3, 2, 'raw-data-v2.csv', 'CSV', 156, 'seed/paper1/raw-data-v2.csv',
   'e3e67dcafc4b3183f8c17431eee4b698487a2ecdc733148dfcbbcbfd6a05cb38', 7, '2026-12-21 10:05:00', '维护成员补充第二版原始数据，尚未进入任何批次', 'RESTRICTED'),
  (11, 9, 1, 'paper2-draft-v1.txt', 'TXT', 147, 'seed/paper2/paper-draft-v1.txt',
   '931d6f473105f28f76838656ad1f233fde7b7529eec7cb51356f1faa6b1ba337', 4, '2026-12-18 09:08:00', '对照项目论文初稿', 'RESTRICTED'),
  (12, 10, 1, 'raw-data-v1.csv', 'CSV', 42, 'seed/paper2/raw-data-v1.csv',
   'e272cab1c47b766f2c8b12b37f2f49b99ece03bb7036e906ec53d5ee751912e9', 4, '2026-12-18 09:09:00', '对照项目受限数据', 'RESTRICTED');

-- ---------- 6. 实验任务、运行、结果 ---------------------------------------------
INSERT INTO experiment (experiment_id, paper_id, title, purpose, plan, metrics, created_by_person_id) VALUES
  (1, 1, '多模态时序建模对比实验',
   '验证不同时序融合策略对科研数据质量评估指标的影响',
   '使用版本化代码与原始数据，在固定随机种子下运行 3 组对比实验',
   '准确率、F1、运行时间', 2);

-- run1 的 sw_env 故意缺少关键软件版本（PyTorch/CUDA），用于主流程第 4 步退回。
INSERT INTO experiment_run (run_id, experiment_id, code_version_id, data_version_id, log_version_id, param_text, hw_env, sw_env, started_at, ended_at, run_status, operator_person_id) VALUES
  (1, 1, 2, 3, 6,
   '{"seed": 42, "batch_size": 64, "epochs": 10, "fusion": "cross_attention"}',
   'CPU: Intel Xeon Gold 6338 x2; RAM: 256 GB',
   'Ubuntu 22.04 / Python 3.11.8',
   '2026-12-19 09:00:00', '2026-12-19 11:30:00', 'SUCCESS', 2);

INSERT INTO experiment_result (result_id, run_id, result_version_id, metric_summary, figure_no, conclusion) VALUES
  (1, 1, 7, 'Accuracy=0.912, F1=0.897, 运行时间=2h30m', '图1',
   '跨注意力融合在长序列数据质量评估上优于基线方法');

-- ---------- 7. 已交付批次（batch1：3/4 已确认） --------------------------------
SET @srhd_actor_account_id = 2;

INSERT INTO submission_batch (batch_id, paper_id, batch_no, initiator_person_id, status, opened_at, created_at, updated_at) VALUES
  (1, 1, 1, 2, 'DRAFT', NULL, '2026-12-20 09:00:00', '2026-12-20 09:00:00');

-- P1 触发器要求 DRAFT 时写入快照、名单、材料清单和实验快照。
INSERT INTO batch_paper_snapshot (batch_id, title, abstract, keywords, venue, doi, public_level, paper_version_id, frozen_at) VALUES
  (1, '基于多模态时序建模的科研数据质量评估方法',
   '研究科研论文原始数据的多模态时序建模与质量评估方法，并给出可复现的实验设置。',
   '科研数据；质量评估；多模态；时序建模', '《数据科学前沿》投稿稿', NULL, 'INSTITUTE', 1,
   '2026-12-20 09:05:00');

INSERT INTO batch_author (batch_id, person_id, author_order, is_corresponding, author_type, affiliation) VALUES
  (1, 2, 1, 1, 'INTERNAL', '科研数据汇交示范研究所'),
  (1, 3, 2, 0, 'INTERNAL', '科研数据汇交示范研究所'),
  (1, 4, 3, 0, 'INTERNAL', '科研数据汇交示范研究所'),
  (1, 5, 4, 0, 'EXTERNAL', '外部合作大学计算机学院');

INSERT INTO batch_material (batch_id, material_id, version_id, material_type, version_no) VALUES
  (1, 1, 1, 'PAPER_DRAFT', 1),
  (1, 2, 2, 'CODE', 1),
  (1, 3, 3, 'RAW_DATA', 1),
  (1, 4, 4, 'DATA_DICT', 1),
  (1, 5, 5, 'CONFIG', 1),
  (1, 6, 6, 'LOG', 1),
  (1, 7, 7, 'RESULT', 1),
  (1, 8, 8, 'README', 1);

INSERT INTO batch_experiment (batch_id, run_id, params_snapshot, hw_env_snapshot, sw_env_snapshot) VALUES
  (1, 1,
   '{"seed": 42, "batch_size": 64, "epochs": 10, "fusion": "cross_attention"}',
   'CPU: Intel Xeon Gold 6338 x2; RAM: 256 GB',
   'Ubuntu 22.04 / Python 3.11.8');

UPDATE submission_batch
   SET status = 'PENDING_AUTHORS',
       opened_at = '2026-12-20 09:10:00',
       updated_at = '2026-12-20 09:10:00'
 WHERE batch_id = 1;

-- 3 位作者已确认（李明远/张倩/陈浩）；周文彬无记录，进度 3/4。
SET @srhd_actor_account_id = 2;
INSERT INTO author_confirmation (batch_id, person_id, status, last_action_at, remark) VALUES
  (1, 2, 'CONFIRMED', '2026-12-20 10:00:00', '确认第一批次论文、材料、实验与环境快照');

SET @srhd_actor_account_id = 3;
INSERT INTO author_confirmation (batch_id, person_id, status, last_action_at, remark) VALUES
  (1, 3, 'CONFIRMED', '2026-12-20 10:05:00', '同意提交');

SET @srhd_actor_account_id = 4;
INSERT INTO author_confirmation (batch_id, person_id, status, last_action_at, remark) VALUES
  (1, 4, 'CONFIRMED', '2026-12-20 10:10:00', '同意提交');

SET @srhd_actor_account_id = NULL;
COMMIT;

-- ---------- 8. 自检输出 --------------------------------------------------------
SELECT 'ACCOUNTS' AS check_item, COUNT(*) AS row_count FROM account
UNION ALL SELECT 'PAPERS', COUNT(*) FROM paper
UNION ALL SELECT 'MATERIAL_VERSIONS', COUNT(*) FROM material_version
UNION ALL SELECT 'OPEN_BATCHES', COUNT(*) FROM submission_batch WHERE active_paper_id IS NOT NULL;

SELECT b.batch_id, b.batch_no, b.status,
       v.author_total, v.confirmed_total, v.pending_total, v.objection_total
  FROM submission_batch b
  JOIN v_batch_confirmation_progress v ON v.batch_id = b.batch_id
 WHERE b.batch_id = 1;
