-- =============================================================================
-- 科研论文原始数据汇交管理平台  P0 触发器（20 个）
-- 依赖：sql/01-schema.sql
-- 执行：mysql --default-character-set=utf8mb4 -u root -p paper_submission < 04-trigger.sql
-- 说明：MySQL 触发器以 definer（通常是 root）权限执行；应用账号无需
--       confirmation_history / operation_log 的 INSERT 权限。
--       所有业务错误统一 SQLSTATE '45000'（客户端 ERROR 1644）。
-- =============================================================================

SET NAMES utf8mb4;

-- ---------- 1. 确认历史不可改、不可删 -----------------------------------------
DROP TRIGGER IF EXISTS trg_confirmation_history_no_update;
DELIMITER $$
CREATE TRIGGER trg_confirmation_history_no_update
BEFORE UPDATE ON confirmation_history
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000'
    SET MESSAGE_TEXT = 'E4101 confirmation_history is append-only';
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_confirmation_history_no_delete;
DELIMITER $$
CREATE TRIGGER trg_confirmation_history_no_delete
BEFORE DELETE ON confirmation_history
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000'
    SET MESSAGE_TEXT = 'E4101 confirmation_history is append-only';
END$$
DELIMITER ;

-- ---------- 2. 操作日志不可改、不可删 -----------------------------------------
DROP TRIGGER IF EXISTS trg_operation_log_no_update;
DELIMITER $$
CREATE TRIGGER trg_operation_log_no_update
BEFORE UPDATE ON operation_log
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000'
    SET MESSAGE_TEXT = 'E4102 operation_log is append-only';
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_operation_log_no_delete;
DELIMITER $$
CREATE TRIGGER trg_operation_log_no_delete
BEFORE DELETE ON operation_log
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000'
    SET MESSAGE_TEXT = 'E4102 operation_log is append-only';
END$$
DELIMITER ;

-- ---------- 3. 当前确认不可删除 -----------------------------------------------
DROP TRIGGER IF EXISTS trg_author_confirmation_no_delete;
DELIMITER $$
CREATE TRIGGER trg_author_confirmation_no_delete
BEFORE DELETE ON author_confirmation
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000'
    SET MESSAGE_TEXT = 'E4103 author_confirmation cannot be deleted; use WITHDRAWN';
END$$
DELIMITER ;

-- ---------- 4. 确认写入状态守卫 -----------------------------------------------
DROP TRIGGER IF EXISTS trg_author_confirmation_bi;
DELIMITER $$
CREATE TRIGGER trg_author_confirmation_bi
BEFORE INSERT ON author_confirmation
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(30);
  SELECT status INTO v_status FROM submission_batch WHERE batch_id = NEW.batch_id;
  IF v_status IS NULL OR v_status <> 'PENDING_AUTHORS' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4118 author_confirmation is writable only in PENDING_AUTHORS';
  END IF;
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_author_confirmation_bu;
DELIMITER $$
CREATE TRIGGER trg_author_confirmation_bu
BEFORE UPDATE ON author_confirmation
FOR EACH ROW
BEGIN
  DECLARE v_old VARCHAR(30);
  DECLARE v_new VARCHAR(30);

  IF NEW.batch_id <> OLD.batch_id OR NEW.person_id <> OLD.person_id THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4119 author_confirmation identity columns are immutable';
  END IF;

  SELECT status INTO v_old FROM submission_batch WHERE batch_id = OLD.batch_id;
  SELECT status INTO v_new FROM submission_batch WHERE batch_id = NEW.batch_id;
  IF v_old IS NULL OR v_new IS NULL
     OR v_old NOT IN ('PENDING_AUTHORS','AUTHORS_CONFIRMED')
     OR v_new NOT IN ('PENDING_AUTHORS','AUTHORS_CONFIRMED') THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4119 author_confirmation is frozen after AUTHORS_CONFIRMED';
  END IF;
END$$
DELIMITER ;

-- ---------- 5. 批次作者名单：仅 DRAFT 可增删改 --------------------------------
DROP TRIGGER IF EXISTS trg_batch_author_no_insert;
DELIMITER $$
CREATE TRIGGER trg_batch_author_no_insert
BEFORE INSERT ON batch_author
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(30);
  SELECT status INTO v_status FROM submission_batch WHERE batch_id = NEW.batch_id;
  IF v_status IS NULL OR v_status <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4116 batch_author is writable only in DRAFT';
  END IF;
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_batch_author_no_update;
DELIMITER $$
CREATE TRIGGER trg_batch_author_no_update
BEFORE UPDATE ON batch_author
FOR EACH ROW
BEGIN
  DECLARE v_old VARCHAR(30);
  DECLARE v_new VARCHAR(30);

  IF NEW.batch_id <> OLD.batch_id OR NEW.person_id <> OLD.person_id THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4117 batch_author identity columns are immutable';
  END IF;

  SELECT status INTO v_old FROM submission_batch WHERE batch_id = OLD.batch_id;
  SELECT status INTO v_new FROM submission_batch WHERE batch_id = NEW.batch_id;
  IF v_old IS NULL OR v_new IS NULL OR v_old <> 'DRAFT' OR v_new <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4105 batch_author is frozen after DRAFT';
  END IF;
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_batch_author_no_delete;
DELIMITER $$
CREATE TRIGGER trg_batch_author_no_delete
BEFORE DELETE ON batch_author
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(30);
  DECLARE v_cnt INT;

  SELECT COUNT(*) INTO v_cnt
    FROM author_confirmation
   WHERE batch_id = OLD.batch_id AND person_id = OLD.person_id;
  IF v_cnt > 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4106 batch_author has confirmation records';
  END IF;

  SELECT COUNT(*) INTO v_cnt
    FROM confirmation_history
   WHERE batch_id = OLD.batch_id AND person_id = OLD.person_id;
  IF v_cnt > 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4106 batch_author has confirmation history';
  END IF;

  SELECT status INTO v_status FROM submission_batch WHERE batch_id = OLD.batch_id;
  IF v_status IS NULL OR v_status <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4105 batch_author is frozen after DRAFT';
  END IF;
END$$
DELIMITER ;

-- ---------- 6. 批次删除守卫 ---------------------------------------------------
DROP TRIGGER IF EXISTS trg_submission_batch_no_delete;
DELIMITER $$
CREATE TRIGGER trg_submission_batch_no_delete
BEFORE DELETE ON submission_batch
FOR EACH ROW
BEGIN
  DECLARE v_cnt INT;

  IF OLD.status <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4107 only DRAFT batches can be deleted';
  END IF;

  SELECT COUNT(*) INTO v_cnt FROM author_confirmation WHERE batch_id = OLD.batch_id;
  IF v_cnt > 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4108 batch has confirmation records';
  END IF;

  SELECT COUNT(*) INTO v_cnt FROM confirmation_history WHERE batch_id = OLD.batch_id;
  IF v_cnt > 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4108 batch has confirmation history';
  END IF;

  SELECT COUNT(*) INTO v_cnt FROM batch_author WHERE batch_id = OLD.batch_id;
  IF v_cnt > 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4109 batch still has author rows';
  END IF;

  SELECT COUNT(*) INTO v_cnt FROM batch_paper_snapshot WHERE batch_id = OLD.batch_id;
  IF v_cnt > 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4109 batch still has paper snapshot';
  END IF;

  SELECT COUNT(*) INTO v_cnt FROM batch_material WHERE batch_id = OLD.batch_id;
  IF v_cnt > 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4109 batch still has material rows';
  END IF;

  SELECT COUNT(*) INTO v_cnt FROM batch_experiment WHERE batch_id = OLD.batch_id;
  IF v_cnt > 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4109 batch still has experiment rows';
  END IF;

  SELECT COUNT(*) INTO v_cnt FROM submission WHERE batch_id = OLD.batch_id;
  IF v_cnt > 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4109 batch still has a submission';
  END IF;
END$$
DELIMITER ;

-- ---------- 7. 终态必须带结束时间与原因 ---------------------------------------
DROP TRIGGER IF EXISTS trg_submission_batch_terminal_reason_bi;
DELIMITER $$
CREATE TRIGGER trg_submission_batch_terminal_reason_bi
BEFORE INSERT ON submission_batch
FOR EACH ROW
BEGIN
  IF NEW.status IN ('WITHDRAWN','ARCHIVED')
     AND (NEW.closed_at IS NULL OR NEW.close_reason IS NULL OR TRIM(NEW.close_reason) = '') THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4110 terminal batch requires closed_at and close_reason';
  END IF;
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_submission_batch_terminal_reason_bu;
DELIMITER $$
CREATE TRIGGER trg_submission_batch_terminal_reason_bu
BEFORE UPDATE ON submission_batch
FOR EACH ROW
BEGIN
  IF NEW.status IN ('WITHDRAWN','ARCHIVED')
     AND (NEW.closed_at IS NULL OR NEW.close_reason IS NULL OR TRIM(NEW.close_reason) = '') THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4110 terminal batch requires closed_at and close_reason';
  END IF;
END$$
DELIMITER ;

-- ---------- 8. 审计写入：作者确认 ---------------------------------------------
DROP TRIGGER IF EXISTS trg_author_confirmation_ai;
DELIMITER $$
CREATE TRIGGER trg_author_confirmation_ai
AFTER INSERT ON author_confirmation
FOR EACH ROW
BEGIN
  INSERT INTO confirmation_history (batch_id, person_id, action, action_at, remark)
  VALUES (NEW.batch_id, NEW.person_id,
          CASE NEW.status
            WHEN 'CONFIRMED' THEN 'CONFIRM'
            WHEN 'WITHDRAWN' THEN 'WITHDRAW'
            ELSE 'OBJECT'
          END,
          COALESCE(NEW.last_action_at, NOW()), NEW.remark);

  INSERT INTO operation_log
    (operator_account_id, operator_person_id, target_type, target_id, action, detail)
  VALUES
    (NULLIF(@srhd_actor_account_id, 0), NEW.person_id, 'BATCH_AUTHOR', NEW.batch_id,
     CASE NEW.status
       WHEN 'CONFIRMED' THEN 'AUTHOR_CONFIRM'
       WHEN 'WITHDRAWN' THEN 'AUTHOR_WITHDRAW'
       ELSE 'AUTHOR_OBJECT'
     END,
     JSON_OBJECT('batch_id', NEW.batch_id, 'person_id', NEW.person_id, 'status', NEW.status));
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_author_confirmation_au;
DELIMITER $$
CREATE TRIGGER trg_author_confirmation_au
AFTER UPDATE ON author_confirmation
FOR EACH ROW
BEGIN
  IF NEW.status <> OLD.status THEN
    INSERT INTO confirmation_history (batch_id, person_id, action, action_at, remark)
    VALUES (NEW.batch_id, NEW.person_id,
            CASE NEW.status
              WHEN 'CONFIRMED' THEN 'CONFIRM'
              WHEN 'WITHDRAWN' THEN 'WITHDRAW'
              ELSE 'OBJECT'
            END,
            COALESCE(NEW.last_action_at, NOW()), NEW.remark);

    INSERT INTO operation_log
      (operator_account_id, operator_person_id, target_type, target_id, action, detail)
    VALUES
      (NULLIF(@srhd_actor_account_id, 0), NEW.person_id, 'BATCH_AUTHOR', NEW.batch_id,
       CASE NEW.status
         WHEN 'CONFIRMED' THEN 'AUTHOR_CONFIRM'
         WHEN 'WITHDRAWN' THEN 'AUTHOR_WITHDRAW'
         ELSE 'AUTHOR_OBJECT'
       END,
       JSON_OBJECT('batch_id', NEW.batch_id, 'person_id', NEW.person_id,
                   'from', OLD.status, 'to', NEW.status));
  END IF;
END$$
DELIMITER ;

-- ---------- 9. 审计写入：批次状态 ---------------------------------------------
DROP TRIGGER IF EXISTS trg_submission_batch_au;
DELIMITER $$
CREATE TRIGGER trg_submission_batch_au
AFTER UPDATE ON submission_batch
FOR EACH ROW
BEGIN
  IF NEW.status <> OLD.status THEN
    INSERT INTO operation_log
      (operator_account_id, operator_person_id, target_type, target_id, action, detail)
    VALUES
      (NULLIF(@srhd_actor_account_id, 0),
       COALESCE(NEW.initiator_person_id, OLD.initiator_person_id),
       'SUBMISSION_BATCH', NEW.batch_id, 'BATCH_STATUS',
       JSON_OBJECT('from', OLD.status, 'to', NEW.status, 'reason', NEW.close_reason));
  END IF;
END$$
DELIMITER ;

-- ---------- 10. 公开版本不允许申请 -------------------------------------------
DROP TRIGGER IF EXISTS trg_access_request_restricted;
DELIMITER $$
CREATE TRIGGER trg_access_request_restricted
BEFORE INSERT ON access_request
FOR EACH ROW
BEGIN
  DECLARE v_level VARCHAR(20);
  SELECT access_level INTO v_level FROM material_version WHERE version_id = NEW.version_id;
  IF v_level = 'PUBLIC' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4201 public version does not require access_request';
  END IF;
END$$
DELIMITER ;

-- ---------- 11. 授权必须来自已批准申请，且版本/人一致 -------------------------
DROP TRIGGER IF EXISTS trg_access_grant_approved;
DELIMITER $$
CREATE TRIGGER trg_access_grant_approved
BEFORE INSERT ON access_grant
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(20);
  DECLARE v_req_version BIGINT UNSIGNED;
  DECLARE v_applicant BIGINT UNSIGNED;

  SELECT status, version_id, applicant_person_id
    INTO v_status, v_req_version, v_applicant
    FROM access_request
   WHERE request_id = NEW.request_id;

  IF v_status IS NULL OR v_status <> 'APPROVED' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4202 access_grant requires an APPROVED access_request';
  END IF;
  IF NEW.version_id <> v_req_version THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4203 access_grant version must equal access_request.version_id';
  END IF;
  IF NEW.granted_person_id <> v_applicant THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4204 access_grant person must equal access_request.applicant_person_id';
  END IF;
END$$
DELIMITER ;

-- ---------- 12. 申请/授权身份列不可改 -----------------------------------------
DROP TRIGGER IF EXISTS trg_access_request_update_guard;
DELIMITER $$
CREATE TRIGGER trg_access_request_update_guard
BEFORE UPDATE ON access_request
FOR EACH ROW
BEGIN
  IF NEW.version_id <> OLD.version_id
     OR NEW.applicant_person_id <> OLD.applicant_person_id THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4205 access_request version/applicant are immutable';
  END IF;
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_access_grant_update_guard;
DELIMITER $$
CREATE TRIGGER trg_access_grant_update_guard
BEFORE UPDATE ON access_grant
FOR EACH ROW
BEGIN
  IF NOT (NEW.request_id <=> OLD.request_id)
     OR NOT (NEW.version_id <=> OLD.version_id)
     OR NOT (NEW.granted_person_id <=> OLD.granted_person_id)
     OR NOT (NEW.approved_by_person_id <=> OLD.approved_by_person_id)
     OR NOT (NEW.approved_at <=> OLD.approved_at) THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4206 access_grant identity columns are immutable';
  END IF;
END$$
DELIMITER ;

-- 20 个 P0 触发器创建完毕。
