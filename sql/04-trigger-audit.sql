-- =============================================================================
-- 科研论文原始数据汇交管理平台  关键变更审计触发器（补充审计，不改变 20 个 P0 计数）
-- 依赖：sql/01-schema.sql、sql/04-trigger.sql
-- 目标：MySQL 8.0.45
-- 执行：mysql --default-character-set=utf8mb4 -u root -p paper_submission < 04-trigger-audit.sql
-- 说明：P0 已审计作者确认与批次状态；本文件补齐：
--       * 材料新增版本（MATERIAL_VERSION_CREATE）
--       * 送审单创建（SUBMISSION_CREATE）
--       * 送审受理（SUBMISSION_ACCEPT）
--       * 审核结论（SUBMISSION_APPROVE / SUBMISSION_REJECT）
--       审计写入 operation_log；operation_log 本身由 P0 触发器保持 append-only。
--       操作者优先取会话变量 @srhd_actor_account_id 解析；未提供时回退到业务字段。
-- =============================================================================
SET NAMES utf8mb4;

-- 1) 材料新增版本 audit --------------------------------------------------------
DROP TRIGGER IF EXISTS trg_material_version_ai_audit;
DELIMITER $$
CREATE TRIGGER trg_material_version_ai_audit
AFTER INSERT ON material_version
FOR EACH ROW
BEGIN
  INSERT INTO operation_log
    (operator_account_id, operator_person_id, target_type, target_id, action, detail)
  VALUES
    (NULLIF(@srhd_actor_account_id, 0),
     COALESCE((SELECT a.person_id FROM account a
                WHERE a.account_id = NULLIF(@srhd_actor_account_id, 0)),
              NEW.uploader_person_id),
     'MATERIAL_VERSION',
     NEW.version_id,
     'MATERIAL_VERSION_CREATE',
     JSON_OBJECT(
       'material_id', NEW.material_id,
       'version_id', NEW.version_id,
       'version_no', NEW.version_no,
       'file_name', NEW.file_name,
       'sha256', NEW.sha256,
       'access_level', NEW.access_level,
       'uploader_person_id', NEW.uploader_person_id
     ));
END$$
DELIMITER ;

-- 2) 送审单创建 audit ----------------------------------------------------------
DROP TRIGGER IF EXISTS trg_submission_ai_audit;
DELIMITER $$
CREATE TRIGGER trg_submission_ai_audit
AFTER INSERT ON submission
FOR EACH ROW
BEGIN
  INSERT INTO operation_log
    (operator_account_id, operator_person_id, target_type, target_id, action, detail)
  VALUES
    (NULLIF(@srhd_actor_account_id, 0),
     COALESCE((SELECT a.person_id FROM account a
                WHERE a.account_id = NULLIF(@srhd_actor_account_id, 0)),
              NEW.submitter_person_id),
     'SUBMISSION',
     NEW.submission_id,
     'SUBMISSION_CREATE',
     JSON_OBJECT(
       'submission_id', NEW.submission_id,
       'batch_id', NEW.batch_id,
       'submitter_person_id', NEW.submitter_person_id,
       'status', NEW.status
     ));
END$$
DELIMITER ;

-- 3) 送审受理/审核结论 audit ----------------------------------------------------
DROP TRIGGER IF EXISTS trg_submission_au_audit;
DELIMITER $$
CREATE TRIGGER trg_submission_au_audit
AFTER UPDATE ON submission
FOR EACH ROW
BEGIN
  IF NOT (NEW.status <=> OLD.status)
     OR NOT (NEW.decision <=> OLD.decision)
     OR NOT (NEW.comment <=> OLD.comment)
     OR NOT (NEW.reviewer_person_id <=> OLD.reviewer_person_id)
     OR NOT (NEW.accepted_by_person_id <=> OLD.accepted_by_person_id) THEN
    INSERT INTO operation_log
      (operator_account_id, operator_person_id, target_type, target_id, action, detail)
    VALUES
      (NULLIF(@srhd_actor_account_id, 0),
       COALESCE((SELECT a.person_id FROM account a
                  WHERE a.account_id = NULLIF(@srhd_actor_account_id, 0)),
                NEW.reviewer_person_id,
                NEW.accepted_by_person_id,
                NEW.submitter_person_id),
       'SUBMISSION',
       NEW.submission_id,
       CASE
         WHEN NEW.decision = 'APPROVE' THEN 'SUBMISSION_APPROVE'
         WHEN NEW.decision = 'REJECT' THEN 'SUBMISSION_REJECT'
         WHEN NEW.status = 'ACCEPTED' THEN 'SUBMISSION_ACCEPT'
         ELSE 'SUBMISSION_UPDATE'
       END,
       JSON_OBJECT(
         'submission_id', NEW.submission_id,
         'batch_id', NEW.batch_id,
         'from_status', OLD.status,
         'to_status', NEW.status,
         'decision', NEW.decision,
         'comment', NEW.comment,
         'reviewer_person_id', NEW.reviewer_person_id,
         'accepted_by_person_id', NEW.accepted_by_person_id,
         'decided_at', NEW.decided_at
       ));
  END IF;
END$$
DELIMITER ;

-- 补充审计触发器创建完毕；P0 仍为 20 个，P1 仍为 9 个。
