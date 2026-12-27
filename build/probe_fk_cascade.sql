-- 探针：验证 MySQL 8.0 级联删除是否会激活触发器
-- 用法：mysql --default-character-set=utf8mb4 fkprobe < build/probe_fk_cascade.sql
USE fkprobe;

INSERT INTO institute (code, name) VALUES ('INST01', '测试所');

INSERT INTO person (institute_id, staff_no, name)
VALUES (1, 'P01', '张一'), (1, 'P02', '张二');

INSERT INTO paper (institute_id, owner_person_id, title)
VALUES (1, 1, '测试论文：级联删除探针');

INSERT INTO submission_batch (paper_id, batch_no, initiator_person_id, status)
VALUES (1, 1, 1, 'PENDING_AUTHORS');

INSERT INTO batch_author (batch_id, person_id, author_order, author_type)
VALUES (1, 1, 1, 'INTERNAL'), (1, 2, 2, 'INTERNAL');

INSERT INTO confirmation_history (batch_id, person_id, action)
VALUES (1, 1, 'CONFIRM'), (1, 2, 'CONFIRM');

CREATE TABLE audit_probe (
  probe_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  note     VARCHAR(160),
  at       DATETIME DEFAULT CURRENT_TIMESTAMP
);

DELIMITER $$
CREATE TRIGGER trg_probe_ch_del BEFORE DELETE ON confirmation_history
FOR EACH ROW
BEGIN
  INSERT INTO audit_probe (note) VALUES (CONCAT('confirmation_history 被删 id=', OLD.history_id,
                                                ' person=', OLD.person_id));
END$$
CREATE TRIGGER trg_probe_ba_del BEFORE DELETE ON batch_author
FOR EACH ROW
BEGIN
  INSERT INTO audit_probe (note) VALUES (CONCAT('batch_author 直接删除 person=', OLD.person_id));
END$$
DELIMITER ;

SELECT '① 初始状态' AS step,
       (SELECT COUNT(*) FROM batch_author) AS ba_rows,
       (SELECT COUNT(*) FROM confirmation_history) AS hist_rows,
       (SELECT COUNT(*) FROM audit_probe) AS probe_rows;

-- 路径：删一条 batch_author（移出名单），其确认记录与历史经 CASCADE 一并消失
DELETE FROM batch_author WHERE batch_id = 1 AND person_id = 2;

SELECT '② 删除 batch_author(person=2) 之后' AS step,
       (SELECT COUNT(*) FROM batch_author) AS ba_rows,
       (SELECT COUNT(*) FROM confirmation_history) AS hist_rows,
       (SELECT COUNT(*) FROM audit_probe) AS probe_rows;

SELECT probe_id, note FROM audit_probe ORDER BY probe_id;

-- 路径：删整个批次，看会连带删掉哪些表
SELECT '③ 批次 1 当前关联行数' AS step,
       (SELECT COUNT(*) FROM batch_paper_snapshot WHERE batch_id = 1) AS snapshot_rows,
       (SELECT COUNT(*) FROM batch_author WHERE batch_id = 1) AS ba_rows,
       (SELECT COUNT(*) FROM batch_material WHERE batch_id = 1) AS bm_rows,
       (SELECT COUNT(*) FROM batch_experiment WHERE batch_id = 1) AS be_rows,
       (SELECT COUNT(*) FROM author_confirmation WHERE batch_id = 1) AS ac_rows,
       (SELECT COUNT(*) FROM confirmation_history WHERE batch_id = 1) AS ch_rows,
       (SELECT COUNT(*) FROM submission WHERE batch_id = 1) AS sub_rows;

DELETE FROM submission_batch WHERE batch_id = 1;

SELECT '④ 删除批次 1 之后' AS step,
       (SELECT COUNT(*) FROM batch_author) AS ba_rows,
       (SELECT COUNT(*) FROM author_confirmation) AS ac_rows,
       (SELECT COUNT(*) FROM confirmation_history) AS ch_rows,
       (SELECT COUNT(*) FROM audit_probe) AS probe_rows;

SELECT '⑤ 探针表最终内容（若为空，说明级联删除未触发任何触发器）' AS step;
SELECT probe_id, note FROM audit_probe ORDER BY probe_id;
