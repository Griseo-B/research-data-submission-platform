-- =============================================================================
-- 科研论文原始数据汇交管理平台  P1 快照冻结触发器（9 个，默认不执行）
-- 依赖：sql/01-schema.sql、sql/04-trigger.sql
-- 说明：P1 为后置项，不混入 20 个 P0；本文件默认不执行。
--       启用后，三张批次快照表只在批次 DRAFT 阶段可写，进入
--       PENDING_AUTHORS 及以后即冻结；batch_id 主键不可改。
-- =============================================================================

SET NAMES utf8mb4;

-- ---------- batch_paper_snapshot ---------------------------------------------
DROP TRIGGER IF EXISTS trg_batch_paper_snapshot_bi;
DELIMITER $$
CREATE TRIGGER trg_batch_paper_snapshot_bi
BEFORE INSERT ON batch_paper_snapshot
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(30);
  SELECT status INTO v_status FROM submission_batch WHERE batch_id = NEW.batch_id;
  IF v_status IS NULL OR v_status <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4130 batch_paper_snapshot is writable only in DRAFT';
  END IF;
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_batch_paper_snapshot_bu;
DELIMITER $$
CREATE TRIGGER trg_batch_paper_snapshot_bu
BEFORE UPDATE ON batch_paper_snapshot
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(30);
  IF NEW.batch_id <> OLD.batch_id THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4131 batch_paper_snapshot.batch_id is immutable';
  END IF;
  SELECT status INTO v_status FROM submission_batch WHERE batch_id = OLD.batch_id;
  IF v_status IS NULL OR v_status <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4131 batch_paper_snapshot is frozen after DRAFT';
  END IF;
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_batch_paper_snapshot_bd;
DELIMITER $$
CREATE TRIGGER trg_batch_paper_snapshot_bd
BEFORE DELETE ON batch_paper_snapshot
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(30);
  SELECT status INTO v_status FROM submission_batch WHERE batch_id = OLD.batch_id;
  IF v_status IS NULL OR v_status <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4132 batch_paper_snapshot is frozen after DRAFT';
  END IF;
END$$
DELIMITER ;

-- ---------- batch_material ---------------------------------------------------
DROP TRIGGER IF EXISTS trg_batch_material_bi;
DELIMITER $$
CREATE TRIGGER trg_batch_material_bi
BEFORE INSERT ON batch_material
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(30);
  SELECT status INTO v_status FROM submission_batch WHERE batch_id = NEW.batch_id;
  IF v_status IS NULL OR v_status <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4133 batch_material is writable only in DRAFT';
  END IF;
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_batch_material_bu;
DELIMITER $$
CREATE TRIGGER trg_batch_material_bu
BEFORE UPDATE ON batch_material
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(30);
  IF NEW.batch_id <> OLD.batch_id THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4134 batch_material.batch_id is immutable';
  END IF;
  SELECT status INTO v_status FROM submission_batch WHERE batch_id = OLD.batch_id;
  IF v_status IS NULL OR v_status <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4134 batch_material is frozen after DRAFT';
  END IF;
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_batch_material_bd;
DELIMITER $$
CREATE TRIGGER trg_batch_material_bd
BEFORE DELETE ON batch_material
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(30);
  SELECT status INTO v_status FROM submission_batch WHERE batch_id = OLD.batch_id;
  IF v_status IS NULL OR v_status <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4135 batch_material is frozen after DRAFT';
  END IF;
END$$
DELIMITER ;

-- ---------- batch_experiment -------------------------------------------------
DROP TRIGGER IF EXISTS trg_batch_experiment_bi;
DELIMITER $$
CREATE TRIGGER trg_batch_experiment_bi
BEFORE INSERT ON batch_experiment
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(30);
  SELECT status INTO v_status FROM submission_batch WHERE batch_id = NEW.batch_id;
  IF v_status IS NULL OR v_status <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4136 batch_experiment is writable only in DRAFT';
  END IF;
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_batch_experiment_bu;
DELIMITER $$
CREATE TRIGGER trg_batch_experiment_bu
BEFORE UPDATE ON batch_experiment
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(30);
  IF NEW.batch_id <> OLD.batch_id THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4137 batch_experiment.batch_id is immutable';
  END IF;
  SELECT status INTO v_status FROM submission_batch WHERE batch_id = OLD.batch_id;
  IF v_status IS NULL OR v_status <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4137 batch_experiment is frozen after DRAFT';
  END IF;
END$$
DELIMITER ;

DROP TRIGGER IF EXISTS trg_batch_experiment_bd;
DELIMITER $$
CREATE TRIGGER trg_batch_experiment_bd
BEFORE DELETE ON batch_experiment
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(30);
  SELECT status INTO v_status FROM submission_batch WHERE batch_id = OLD.batch_id;
  IF v_status IS NULL OR v_status <> 'DRAFT' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'E4138 batch_experiment is frozen after DRAFT';
  END IF;
END$$
DELIMITER ;

-- 9 个 P1 触发器创建完毕；默认不随 P0 执行。
