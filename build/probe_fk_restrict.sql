-- 探针二：CASCADE 的最坏路径 + 改为 RESTRICT 后的行为
-- 用法：mysql --default-character-set=utf8mb4 fkprobe < build/probe_fk_restrict.sql
USE fkprobe;

-- ---------- 数据：论文 1 有批次；论文 2 没有任何批次，但有材料/版本/实验链 ----------
INSERT INTO institute (code, name) VALUES ('INST01', '测试所');
INSERT INTO person (institute_id, staff_no, name)
VALUES (1, 'P01', '张一'), (1, 'P02', '张二'), (1, 'P03', '张三');

INSERT INTO paper (institute_id, owner_person_id, title)
VALUES (1, 1, '论文一：有批次'), (1, 3, '论文二：无批次，但有材料与实验');

INSERT INTO paper_author (paper_id, person_id, author_order) VALUES
  (1, 1, 1), (1, 2, 2),
  (2, 3, 1);

INSERT INTO submission_batch (paper_id, batch_no, initiator_person_id, status)
VALUES (1, 1, 1, 'PENDING_AUTHORS');
INSERT INTO batch_author (batch_id, person_id, author_order, author_type)
VALUES (1, 1, 1, 'INTERNAL'), (1, 2, 2, 'INTERNAL');
INSERT INTO author_confirmation (batch_id, person_id, status) VALUES (1, 1, 'CONFIRMED'), (1, 2, 'CONFIRMED');
INSERT INTO confirmation_history (batch_id, person_id, action) VALUES (1, 1, 'CONFIRM'), (1, 2, 'CONFIRM');

INSERT INTO material (paper_id, material_type, name, created_by_person_id)
VALUES (2, 'CODE', '训练脚本', 3), (2, 'RAW_DATA', '原始数据', 3);
INSERT INTO material_version (material_id, version_no, file_name, file_format, storage_key, sha256, uploader_person_id)
VALUES (1, 1, 'train.py', 'PY', 'p2/code/v1', REPEAT('a', 64), 3),
       (2, 1, 'raw.tar.gz', 'TGZ', 'p2/data/v1', REPEAT('b', 64), 3);
INSERT INTO experiment (paper_id, title, created_by_person_id) VALUES (2, '消融实验', 3);
INSERT INTO experiment_run (experiment_id, started_at, operator_person_id, code_version_id, data_version_id)
VALUES (1, '2026-11-20 10:00:00', 3, 1, 2);
INSERT INTO experiment_result (run_id, result_version_id) VALUES (1, 1);

SELECT '① 删除论文 2 之前' AS step,
       (SELECT COUNT(*) FROM paper_author WHERE paper_id = 2)  AS authors,
       (SELECT COUNT(*) FROM material WHERE paper_id = 2)      AS materials,
       (SELECT COUNT(*) FROM material_version)                 AS versions,
       (SELECT COUNT(*) FROM experiment WHERE paper_id = 2)    AS experiments,
       (SELECT COUNT(*) FROM experiment_run)                   AS runs,
       (SELECT COUNT(*) FROM experiment_result)                AS results;

-- 论文 2 没有批次，submission_batch.paper_id 的 RESTRICT 挡不住它
DELETE FROM paper WHERE paper_id = 2;

SELECT '② 删除论文 2 之后（一句 DELETE，连带清空 6 张表）' AS step,
       (SELECT COUNT(*) FROM paper_author WHERE paper_id = 2)  AS authors,
       (SELECT COUNT(*) FROM material WHERE paper_id = 2)      AS materials,
       (SELECT COUNT(*) FROM material_version)                 AS versions,
       (SELECT COUNT(*) FROM experiment WHERE paper_id = 2)    AS experiments,
       (SELECT COUNT(*) FROM experiment_run)                   AS runs,
       (SELECT COUNT(*) FROM experiment_result)                AS results;

-- ---------- 迁移：三条最关键的引用改为 RESTRICT ----------
ALTER TABLE confirmation_history DROP FOREIGN KEY fk_confirmation_history_batch_author;
ALTER TABLE confirmation_history
  ADD CONSTRAINT fk_confirmation_history_batch_author
  FOREIGN KEY (batch_id, person_id) REFERENCES batch_author (batch_id, person_id)
  ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE author_confirmation DROP FOREIGN KEY fk_author_confirmation_batch_author;
ALTER TABLE author_confirmation
  ADD CONSTRAINT fk_author_confirmation_batch_author
  FOREIGN KEY (batch_id, person_id) REFERENCES batch_author (batch_id, person_id)
  ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE batch_author DROP FOREIGN KEY fk_batch_author_batch_id;
ALTER TABLE batch_author
  ADD CONSTRAINT fk_batch_author_batch_id
  FOREIGN KEY (batch_id) REFERENCES submission_batch (batch_id)
  ON DELETE RESTRICT ON UPDATE RESTRICT;

SELECT '③ 改为 RESTRICT 后：尝试把作者 2 移出名单' AS step;
DELETE FROM batch_author WHERE batch_id = 1 AND person_id = 2;
SELECT '   （上一句应报 1451）' AS note;

SELECT '④ 改为 RESTRICT 后：尝试删除批次' AS step;
DELETE FROM submission_batch WHERE batch_id = 1;
SELECT '   （上一句应报 1451）' AS note;

SELECT '⑤ 改为 RESTRICT 后：尝试删除仍在名单中的人员 2' AS step;
DELETE FROM person WHERE person_id = 2;
SELECT '   （上一句应报 1451）' AS note;

SELECT '⑥ 数据仍在' AS step,
       (SELECT COUNT(*) FROM batch_author WHERE batch_id = 1) AS ba_rows,
       (SELECT COUNT(*) FROM author_confirmation) AS ac_rows,
       (SELECT COUNT(*) FROM confirmation_history) AS ch_rows;

SELECT '⑦ 用状态表达“作废”，不动历史行' AS step;
UPDATE submission_batch SET status = 'WITHDRAWN' WHERE batch_id = 1;
SELECT batch_id, status FROM submission_batch;
SELECT COUNT(*) AS ch_rows_after_withdraw FROM confirmation_history;
