-- =============================================================================
-- 科研论文原始数据汇交管理平台  02 查询脚本
-- 依赖：sql/01-schema.sql（02 可在 04/05 之后重复执行，均为只读查询）
-- 目标：MySQL 8.0.45
-- 执行：mysql --default-character-set=utf8mb4 -u root -p paper_submission < 02-query.sql
--
-- 三类必查查询：
--   Q1 作者确认明细（批次 + 名单 + 当前确认 + 历史次数）
--   Q2 研究所未完成确认论文（按研究所、待确认人数、待确认名单）
--   Q3 实验结果反向追溯（结果版本 -> 运行 -> 代码/数据/日志版本 -> 批次）
-- 另附：Q4 汇交总览视图示例、Q5 作者待办查询、两条代表查询的 EXPLAIN。
--
-- 可通过会话变量指定参数，例如：
--   SET @batch_id = 1; SET @institute_id = 1; SET @result_version_id = 7;
--   CLIENT 变量未指定时使用当前库中的第一条记录，便于空库/演示库重复执行。
-- =============================================================================
SET NAMES utf8mb4;

SET @institute_id = IFNULL(@institute_id, 1);
SET @person_id = IFNULL(@person_id, (SELECT MIN(person_id) FROM person));
SET @batch_id = IFNULL(@batch_id, (SELECT MIN(batch_id) FROM submission_batch));
SET @result_version_id = IFNULL(@result_version_id, (SELECT MIN(result_version_id) FROM experiment_result));

-- Q1：作者确认明细 ------------------------------------------------------------
SELECT p.paper_id,
       p.title AS paper_title,
       b.batch_id,
       b.batch_no,
       b.status AS batch_status,
       ba.author_order,
       per.person_id,
       per.name AS author_name,
       ba.author_type,
       ba.is_corresponding,
       COALESCE(ac.status, 'PENDING') AS confirmation_status,
       ac.last_action_at,
       ac.remark,
       (SELECT COUNT(*)
          FROM confirmation_history ch
         WHERE ch.batch_id = ba.batch_id AND ch.person_id = ba.person_id) AS history_count
  FROM batch_author ba
  JOIN submission_batch b ON b.batch_id = ba.batch_id
  JOIN paper p ON p.paper_id = b.paper_id
  JOIN person per ON per.person_id = ba.person_id
  LEFT JOIN author_confirmation ac
         ON ac.batch_id = ba.batch_id AND ac.person_id = ba.person_id
 WHERE ba.batch_id = @batch_id
 ORDER BY ba.author_order;

-- Q2：研究所未完成确认论文 ------------------------------------------------------
SELECT p.paper_id,
       p.title AS paper_title,
       i.name AS institute_name,
       b.batch_id,
       b.batch_no,
       b.status AS batch_status,
       COUNT(*) AS author_total,
       SUM(CASE WHEN ac.status = 'CONFIRMED' THEN 1 ELSE 0 END) AS confirmed_total,
       SUM(CASE WHEN ac.status = 'OBJECTION' THEN 1 ELSE 0 END) AS objection_total,
       COUNT(*) - SUM(CASE WHEN ac.status = 'CONFIRMED' THEN 1 ELSE 0 END) AS pending_total,
       GROUP_CONCAT(
         CASE
           WHEN ac.status IS NULL THEN per.name
           WHEN ac.status = 'OBJECTION' THEN CONCAT(per.name, '(异议)')
         END
         ORDER BY ba.author_order SEPARATOR '、'
       ) AS unconfirmed_names,
       b.opened_at,
       b.updated_at
  FROM paper p
  JOIN institute i ON i.institute_id = p.institute_id
  JOIN submission_batch b ON b.paper_id = p.paper_id
  JOIN batch_author ba ON ba.batch_id = b.batch_id
  JOIN person per ON per.person_id = ba.person_id
  LEFT JOIN author_confirmation ac
         ON ac.batch_id = ba.batch_id AND ac.person_id = ba.person_id
 WHERE p.institute_id = @institute_id
   AND b.status IN ('PENDING_AUTHORS', 'AUTHORS_CONFIRMED')
 GROUP BY p.paper_id, p.title, i.name, b.batch_id, b.batch_no, b.status, b.opened_at, b.updated_at
HAVING SUM(CASE WHEN ac.status = 'CONFIRMED' THEN 1 ELSE 0 END) < COUNT(*)
 ORDER BY b.opened_at DESC, p.paper_id;

-- Q3：实验结果反向追溯 ----------------------------------------------------------
SELECT p.paper_id,
       p.title AS paper_title,
       e.experiment_id,
       e.title AS experiment_title,
       e.purpose,
       e.plan,
       e.metrics AS experiment_metrics,
       run.run_id,
       run.run_status,
       run.param_text,
       run.hw_env,
       run.sw_env,
       run.started_at,
       run.ended_at,
       er.result_id,
       rmv.version_id AS result_version_id,
       rmm.name AS result_material_name,
       rmv.version_no AS result_version_no,
       rmv.file_name AS result_file_name,
       rmv.sha256 AS result_sha256,
       er.metric_summary,
       er.figure_no,
       er.conclusion,
       cv.version_id AS code_version_id,
       cm.name AS code_material_name,
       cv.version_no AS code_version_no,
       cv.file_name AS code_file_name,
       cv.sha256 AS code_sha256,
       dv.version_id AS data_version_id,
       dm.name AS data_material_name,
       dv.version_no AS data_version_no,
       dv.file_name AS data_file_name,
       dv.sha256 AS data_sha256,
       lv.version_id AS log_version_id,
       lm.name AS log_material_name,
       lv.version_no AS log_version_no,
       lv.file_name AS log_file_name,
       lv.sha256 AS log_sha256,
       (SELECT GROUP_CONCAT(CONCAT(b2.batch_no, ':', b2.status) ORDER BY b2.batch_no SEPARATOR ',')
          FROM batch_experiment be
          JOIN submission_batch b2 ON b2.batch_id = be.batch_id
         WHERE be.run_id = run.run_id) AS batches_containing_run
  FROM experiment_result er
  JOIN experiment_run run ON run.run_id = er.run_id
  JOIN experiment e ON e.experiment_id = run.experiment_id
  JOIN paper p ON p.paper_id = e.paper_id
  JOIN material_version rmv ON rmv.version_id = er.result_version_id
  JOIN material rmm ON rmm.material_id = rmv.material_id
  LEFT JOIN material_version cv ON cv.version_id = run.code_version_id
  LEFT JOIN material cm ON cm.material_id = cv.material_id
  LEFT JOIN material_version dv ON dv.version_id = run.data_version_id
  LEFT JOIN material dm ON dm.material_id = dv.material_id
  LEFT JOIN material_version lv ON lv.version_id = run.log_version_id
  LEFT JOIN material lm ON lm.material_id = lv.material_id
 WHERE er.result_version_id = @result_version_id
 ORDER BY er.result_id;

-- Q4：汇交总览视图示例 ----------------------------------------------------------
SELECT paper_id, paper_title, institute_name, owner_name, batch_id, batch_no,
       batch_status, author_total, confirmed_total, objection_total,
       submission_status, review_decision, submitted_at, last_updated_at
  FROM v_submission_overview
 WHERE batch_id = @batch_id;

-- Q5：作者待办（支撑作者待办索引与界面） ----------------------------------------
SELECT b.batch_id,
       b.batch_no,
       b.paper_id,
       p.title AS paper_title,
       b.status AS batch_status,
       b.updated_at,
       COALESCE(ac.status, 'PENDING') AS my_confirmation_status
  FROM batch_author ba
  JOIN submission_batch b ON b.batch_id = ba.batch_id
  JOIN paper p ON p.paper_id = b.paper_id
  LEFT JOIN author_confirmation ac
         ON ac.batch_id = ba.batch_id AND ac.person_id = ba.person_id
 WHERE ba.person_id = @person_id
   AND b.status IN ('PENDING_AUTHORS', 'AUTHORS_CONFIRMED')
 ORDER BY b.updated_at DESC;

-- EXPLAIN 1：作者待办（预期使用 batch_author.person_id 索引，再按主键回表批次） ------
EXPLAIN
SELECT b.batch_id, b.batch_no, p.title, b.status
  FROM batch_author ba
  JOIN submission_batch b ON b.batch_id = ba.batch_id
  JOIN paper p ON p.paper_id = b.paper_id
 WHERE ba.person_id = @person_id
   AND b.status IN ('PENDING_AUTHORS', 'AUTHORS_CONFIRMED')
 ORDER BY b.updated_at DESC;

-- EXPLAIN 2：结果反向追溯（预期使用 experiment_result.result_version_id 索引） ----
EXPLAIN
SELECT er.result_id, run.run_id, run.param_text, run.hw_env, run.sw_env,
       cv.version_id AS code_version_id, dv.version_id AS data_version_id
  FROM experiment_result er
  JOIN experiment_run run ON run.run_id = er.run_id
  LEFT JOIN material_version cv ON cv.version_id = run.code_version_id
  LEFT JOIN material_version dv ON dv.version_id = run.data_version_id
 WHERE er.result_version_id = @result_version_id;
