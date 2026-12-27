-- =============================================================================
-- 科研论文原始数据汇交管理平台  应用账号最小权限
-- 依赖：sql/01-schema.sql、sql/03-proc.sql、sql/04-trigger.sql、sql/04-trigger-audit.sql
-- 执行：mysql --force --default-character-set=utf8mb4 -u root -p < 06-permission.sql
--       （必须在 03-proc.sql 之后执行，存储过程已存在才能授予 EXECUTE）
--
-- 注意：
--   1) 必须加 --force。首次执行时账号可能没有可撤销的授权，REVOKE 会报
--      1141，--force 让脚本继续执行后面的 GRANT；否则账号会被清空但没有授权。
--   2) 生产部署请先修改下面的初始口令，或改用 CREATE USER ... IDENTIFIED BY
--      随机口令后由 DBA 交付。
--   3) 应用连接后执行 SET @srhd_actor_account_id = <当前账号ID>; 供审计触发器
--      记录操作者；取不到时写 NULL，不阻断业务。
-- =============================================================================

SET NAMES utf8mb4;

CREATE USER IF NOT EXISTS 'srhd_app'@'%' IDENTIFIED BY 'Srhd_App_2026!';

-- 1) 清掉 global / schema 级授权（含 GRANT OPTION），否则表级 REVOKE 覆盖不了
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'srhd_app'@'%';
REVOKE ALL PRIVILEGES ON paper_submission.* FROM 'srhd_app'@'%';

-- 2) 24 张基表逐表授权
GRANT SELECT, INSERT, UPDATE ON paper_submission.institute TO 'srhd_app'@'%';
GRANT SELECT, INSERT, UPDATE ON paper_submission.person TO 'srhd_app'@'%';
GRANT SELECT, INSERT, UPDATE ON paper_submission.account TO 'srhd_app'@'%';
GRANT SELECT ON paper_submission.role TO 'srhd_app'@'%';
GRANT SELECT, INSERT, UPDATE ON paper_submission.person_role TO 'srhd_app'@'%';

GRANT SELECT, INSERT, UPDATE ON paper_submission.paper TO 'srhd_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON paper_submission.paper_author TO 'srhd_app'@'%';
GRANT SELECT, INSERT, UPDATE ON paper_submission.paper_maintainer TO 'srhd_app'@'%';
GRANT SELECT, INSERT, UPDATE ON paper_submission.material TO 'srhd_app'@'%';
GRANT SELECT, INSERT ON paper_submission.material_version TO 'srhd_app'@'%';

GRANT SELECT, INSERT, UPDATE, DELETE ON paper_submission.submission_batch TO 'srhd_app'@'%';
GRANT SELECT, INSERT, DELETE ON paper_submission.batch_paper_snapshot TO 'srhd_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON paper_submission.batch_author TO 'srhd_app'@'%';
GRANT SELECT, INSERT, DELETE ON paper_submission.batch_material TO 'srhd_app'@'%';
GRANT SELECT, INSERT, DELETE ON paper_submission.batch_experiment TO 'srhd_app'@'%';
GRANT SELECT, INSERT, UPDATE ON paper_submission.author_confirmation TO 'srhd_app'@'%';
GRANT SELECT ON paper_submission.confirmation_history TO 'srhd_app'@'%';

GRANT SELECT, INSERT, UPDATE ON paper_submission.submission TO 'srhd_app'@'%';

GRANT SELECT, INSERT, UPDATE ON paper_submission.experiment TO 'srhd_app'@'%';
GRANT SELECT, INSERT, UPDATE ON paper_submission.experiment_run TO 'srhd_app'@'%';
GRANT SELECT, INSERT ON paper_submission.experiment_result TO 'srhd_app'@'%';

GRANT SELECT, INSERT ON paper_submission.access_request TO 'srhd_app'@'%';
GRANT UPDATE (status, decided_by_person_id, decided_at, decision_note)
  ON paper_submission.access_request TO 'srhd_app'@'%';

GRANT SELECT, INSERT ON paper_submission.access_grant TO 'srhd_app'@'%';
GRANT UPDATE (download_count, revoked_at)
  ON paper_submission.access_grant TO 'srhd_app'@'%';

GRANT SELECT, INSERT ON paper_submission.operation_log TO 'srhd_app'@'%';

-- 3) 两个视图只读
GRANT SELECT ON paper_submission.v_submission_overview TO 'srhd_app'@'%';
GRANT SELECT ON paper_submission.v_batch_confirmation_progress TO 'srhd_app'@'%';

-- 4) 业务存储过程执行权限（提交送审）
GRANT EXECUTE ON PROCEDURE paper_submission.sp_submit_batch_for_review TO 'srhd_app'@'%';

FLUSH PRIVILEGES;

-- 验收：应看到 24 张表的表级/列级授权，且没有 schema/global 级 ALL
-- SHOW GRANTS FOR 'srhd_app'@'%';
