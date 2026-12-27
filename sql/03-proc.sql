-- =============================================================================
-- 科研论文原始数据汇交管理平台  03 存储过程
-- 依赖：sql/01-schema.sql、sql/04-trigger.sql、sql/04-trigger-audit.sql
-- 目标：MySQL 8.0.45 / InnoDB
-- 执行：mysql --default-character-set=utf8mb4 -u root -p paper_submission < 03-proc.sql
--
-- 过程名：sp_submit_batch_for_review
-- 作用：论文负责人提交批次送审（实际业务，非示例）。
--   输入 p_batch_id      批次ID
--   输出 p_ok            1 成功 / 0 失败
--   输出 p_code          OK / E4001 未全员确认 / E4002 状态不允许 /
--                        E4003 无权限 / E4091 并发冲突 / E5000 数据库异常
--   输出 p_message       可展示给用户的说明
--   输出 p_submission_id 成功时生成的送审单ID，失败时为 NULL
--
-- 调用方式（必须与执行业务的请求使用同一连接）：
--   SET @srhd_actor_account_id = <当前登录 account_id>;
--   CALL sp_submit_batch_for_review(<batch_id>, @ok, @code, @msg, @sid);
--   SELECT @ok, @code, @msg, @sid;
--
-- 事务与并发：
--   * 整个过程由本过程控制一个事务：START TRANSACTION ... COMMIT，
--     任何失败分支均 ROLLBACK。调用前不要在外层开启事务。
--   * 第一把锁是 submission_batch 的批次行（SELECT ... FOR UPDATE）；
--     确认/撤回确认接口也先锁同一批次行，因此“提交送审”和“撤回确认”
--     必然串行：先成功者改变批次状态，后到者看到新状态后被拒绝。
--   * 确认记录与批次作者名单的读取都在批次行锁之后，校验、插入送审单、
--     更新批次状态在同一事务中完成，满足原子性。
--   * 死锁/锁等待超时返回 E4091，由调用方提示刷新后重试。
-- =============================================================================
SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS sp_submit_batch_for_review;

DELIMITER $$
CREATE PROCEDURE sp_submit_batch_for_review(
  IN  p_batch_id BIGINT UNSIGNED,
  OUT p_ok TINYINT,
  OUT p_code VARCHAR(32),
  OUT p_message VARCHAR(255),
  OUT p_submission_id BIGINT UNSIGNED
)
proc_label: BEGIN
  DECLARE v_actor_account_id BIGINT UNSIGNED DEFAULT NULL;
  DECLARE v_actor_person_id BIGINT UNSIGNED DEFAULT NULL;
  DECLARE v_account_status VARCHAR(20) DEFAULT NULL;
  DECLARE v_person_status VARCHAR(20) DEFAULT NULL;
  DECLARE v_role_cnt INT DEFAULT 0;
  DECLARE v_paper_id BIGINT UNSIGNED DEFAULT NULL;
  DECLARE v_batch_status VARCHAR(30) DEFAULT NULL;
  DECLARE v_owner_person_id BIGINT UNSIGNED DEFAULT NULL;
  DECLARE v_institute_id BIGINT UNSIGNED DEFAULT NULL;
  DECLARE v_author_total INT DEFAULT 0;
  DECLARE v_confirmed_total INT DEFAULT 0;
  DECLARE v_submission_cnt INT DEFAULT 0;
  DECLARE v_submission_id BIGINT UNSIGNED DEFAULT NULL;
  DECLARE v_err_msg VARCHAR(255) DEFAULT '';

  DECLARE EXIT HANDLER FOR SQLSTATE '40001'
  BEGIN
    ROLLBACK;
    SET p_ok = 0,
        p_code = 'E4091',
        p_message = '并发冲突：批次确认状态发生变化，请刷新后重试',
        p_submission_id = NULL;
  END;

  DECLARE EXIT HANDLER FOR 1205
  BEGIN
    ROLLBACK;
    SET p_ok = 0,
        p_code = 'E4091',
        p_message = '锁等待超时：请刷新后重试',
        p_submission_id = NULL;
  END;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    GET DIAGNOSTICS CONDITION 1 v_err_msg = MESSAGE_TEXT;
    ROLLBACK;
    SET p_ok = 0,
        p_code = 'E5000',
        p_message = LEFT(CONCAT('提交送审事务失败：', COALESCE(v_err_msg, '未知数据库错误')), 255),
        p_submission_id = NULL;
  END;

  SET p_ok = 0,
      p_code = 'E5000',
      p_message = '提交送审失败',
      p_submission_id = NULL;

  START TRANSACTION;

  -- 1) 操作者：必须是启用账号 + 在职人员 + 有效 PAPER_OWNER
  SET v_actor_account_id = NULLIF(@srhd_actor_account_id, 0);
  IF v_actor_account_id IS NULL THEN
    ROLLBACK;
    SET p_code = 'E4003', p_message = '当前会话缺少操作者账号，不能提交送审';
    LEAVE proc_label;
  END IF;

  SELECT a.status, a.person_id, p.status
    INTO v_account_status, v_actor_person_id, v_person_status
    FROM account a
    JOIN person p ON p.person_id = a.person_id
   WHERE a.account_id = v_actor_account_id;

  IF v_actor_person_id IS NULL
     OR v_account_status <> 'ENABLED'
     OR v_person_status <> 'ACTIVE' THEN
    ROLLBACK;
    SET p_code = 'E4003', p_message = '账号或人员不可用，不能提交送审';
    LEAVE proc_label;
  END IF;

  -- 2) 第一把锁：批次行。与确认/撤回确认按同一顺序加锁。
  SELECT paper_id, status
    INTO v_paper_id, v_batch_status
    FROM submission_batch
   WHERE batch_id = p_batch_id
   FOR UPDATE;

  IF v_paper_id IS NULL THEN
    ROLLBACK;
    SET p_code = 'E4002', p_message = '批次不存在或已被删除';
    LEAVE proc_label;
  END IF;

  SELECT owner_person_id, institute_id
    INTO v_owner_person_id, v_institute_id
    FROM paper
   WHERE paper_id = v_paper_id;

  SELECT COUNT(*)
    INTO v_role_cnt
    FROM person_role
   WHERE person_id = v_actor_person_id
     AND role_code = 'PAPER_OWNER'
     AND revoked_at IS NULL
     AND (institute_id IS NULL OR institute_id = v_institute_id);

  IF v_owner_person_id IS NULL
     OR v_owner_person_id <> v_actor_person_id
     OR v_role_cnt = 0 THEN
    ROLLBACK;
    SET p_code = 'E4003', p_message = '仅论文负责人（具有有效 PAPER_OWNER 角色）可以提交送审';
    LEAVE proc_label;
  END IF;

  -- 3) 作者快照与确认状态：空名单/未全员确认均不可提交
  SELECT COUNT(*) INTO v_author_total
    FROM batch_author
   WHERE batch_id = p_batch_id;

  SELECT COUNT(*) INTO v_confirmed_total
    FROM batch_author ba
    JOIN author_confirmation ac
      ON ac.batch_id = ba.batch_id AND ac.person_id = ba.person_id
   WHERE ba.batch_id = p_batch_id
     AND ac.status = 'CONFIRMED';

  IF v_author_total = 0 THEN
    ROLLBACK;
    SET p_code = 'E4001', p_message = '作者名单为空，不能提交送审';
    LEAVE proc_label;
  END IF;

  IF v_batch_status = 'PENDING_AUTHORS' THEN
    ROLLBACK;
    IF v_confirmed_total < v_author_total THEN
      SET p_code = 'E4001',
          p_message = CONCAT('还有 ', v_author_total - v_confirmed_total, ' 位作者未确认，无法提交送审');
    ELSE
      SET p_code = 'E4002', p_message = '批次状态尚未进入 AUTHORS_CONFIRMED，请先完成确认汇总';
    END IF;
    LEAVE proc_label;
  END IF;

  IF v_batch_status <> 'AUTHORS_CONFIRMED' THEN
    ROLLBACK;
    SET p_code = 'E4002',
        p_message = CONCAT('批次状态不允许提交送审（当前：', COALESCE(v_batch_status, '未知'), '）');
    LEAVE proc_label;
  END IF;

  IF v_confirmed_total < v_author_total THEN
    ROLLBACK;
    SET p_code = 'E4001',
        p_message = CONCAT('还有 ', v_author_total - v_confirmed_total, ' 位作者未确认，无法提交送审');
    LEAVE proc_label;
  END IF;

  SELECT COUNT(*) INTO v_submission_cnt
    FROM submission
   WHERE batch_id = p_batch_id;
  IF v_submission_cnt > 0 THEN
    ROLLBACK;
    SET p_code = 'E4002', p_message = '该批次已存在送审单，不能重复提交';
    LEAVE proc_label;
  END IF;

  -- 4) 原子写入：送审单 + 批次状态 + 触发器审计
  INSERT INTO submission (batch_id, submitter_person_id, submitted_at, status)
  VALUES (p_batch_id, v_actor_person_id, NOW(), 'SUBMITTED');
  SET v_submission_id = LAST_INSERT_ID();

  UPDATE submission_batch
     SET status = 'PENDING_REVIEW',
         submitted_at = NOW(),
         updated_at = NOW()
   WHERE batch_id = p_batch_id
     AND status = 'AUTHORS_CONFIRMED';

  IF ROW_COUNT() <> 1 THEN
    ROLLBACK;
    SET p_code = 'E4091', p_message = '提交时批次状态已被其他操作改变，请刷新后重试';
    LEAVE proc_label;
  END IF;

  COMMIT;

  SET p_ok = 1,
      p_code = 'OK',
      p_message = '提交送审成功',
      p_submission_id = v_submission_id;
END proc_label $$
DELIMITER ;

-- 验收示例（有数据时取消注释执行）：
-- SET @srhd_actor_account_id = 2;
-- CALL sp_submit_batch_for_review(1, @ok, @code, @msg, @sid);
-- SELECT @ok AS ok, @code AS code, @msg AS message, @sid AS submission_id;
