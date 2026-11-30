-- =============================================================================
-- 迁移 01：21 条外键改为 ON DELETE RESTRICT / ON UPDATE RESTRICT
-- 适用：已有 paper_submission 库（基线 62d2881 的 32 RESTRICT + 13 CASCADE + 8 SET NULL）
-- 执行前：mysqldump 备份；在克隆库 paper_submission_migrate 演练。
-- 说明：本脚本可重复执行（每次 DROP + ADD 同一约束）；若约束名被改过，
--       先按 information_schema 核对再执行。
-- =============================================================================

SET NAMES utf8mb4;
SET lock_wait_timeout = 10;

-- 1. paper_author.paper_id
ALTER TABLE paper_author DROP FOREIGN KEY fk_paper_author_paper_id;
ALTER TABLE paper_author ADD CONSTRAINT fk_paper_author_paper_id FOREIGN KEY (paper_id) REFERENCES paper (paper_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 2. paper_maintainer.paper_id
ALTER TABLE paper_maintainer DROP FOREIGN KEY fk_paper_maintainer_paper_id;
ALTER TABLE paper_maintainer ADD CONSTRAINT fk_paper_maintainer_paper_id FOREIGN KEY (paper_id) REFERENCES paper (paper_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 3. material.paper_id
ALTER TABLE material DROP FOREIGN KEY fk_material_paper_id;
ALTER TABLE material ADD CONSTRAINT fk_material_paper_id FOREIGN KEY (paper_id) REFERENCES paper (paper_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 4. material_version.material_id
ALTER TABLE material_version DROP FOREIGN KEY fk_material_version_material_id;
ALTER TABLE material_version ADD CONSTRAINT fk_material_version_material_id FOREIGN KEY (material_id) REFERENCES material (material_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 5. batch_paper_snapshot.batch_id
ALTER TABLE batch_paper_snapshot DROP FOREIGN KEY fk_batch_paper_snapshot_batch_id;
ALTER TABLE batch_paper_snapshot ADD CONSTRAINT fk_batch_paper_snapshot_batch_id FOREIGN KEY (batch_id) REFERENCES submission_batch (batch_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 6. batch_author.batch_id
ALTER TABLE batch_author DROP FOREIGN KEY fk_batch_author_batch_id;
ALTER TABLE batch_author ADD CONSTRAINT fk_batch_author_batch_id FOREIGN KEY (batch_id) REFERENCES submission_batch (batch_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 7. batch_material.batch_id
ALTER TABLE batch_material DROP FOREIGN KEY fk_batch_material_batch_id;
ALTER TABLE batch_material ADD CONSTRAINT fk_batch_material_batch_id FOREIGN KEY (batch_id) REFERENCES submission_batch (batch_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 8. batch_experiment.batch_id
ALTER TABLE batch_experiment DROP FOREIGN KEY fk_batch_experiment_batch_id;
ALTER TABLE batch_experiment ADD CONSTRAINT fk_batch_experiment_batch_id FOREIGN KEY (batch_id) REFERENCES submission_batch (batch_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 9. experiment.paper_id
ALTER TABLE experiment DROP FOREIGN KEY fk_experiment_paper_id;
ALTER TABLE experiment ADD CONSTRAINT fk_experiment_paper_id FOREIGN KEY (paper_id) REFERENCES paper (paper_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 10. experiment_run.experiment_id
ALTER TABLE experiment_run DROP FOREIGN KEY fk_experiment_run_experiment_id;
ALTER TABLE experiment_run ADD CONSTRAINT fk_experiment_run_experiment_id FOREIGN KEY (experiment_id) REFERENCES experiment (experiment_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 11. experiment_result.run_id
ALTER TABLE experiment_result DROP FOREIGN KEY fk_experiment_result_run_id;
ALTER TABLE experiment_result ADD CONSTRAINT fk_experiment_result_run_id FOREIGN KEY (run_id) REFERENCES experiment_run (run_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 12. author_confirmation (batch_id, person_id) -> batch_author
ALTER TABLE author_confirmation DROP FOREIGN KEY fk_author_confirmation_batch_author;
ALTER TABLE author_confirmation ADD CONSTRAINT fk_author_confirmation_batch_author FOREIGN KEY (batch_id, person_id) REFERENCES batch_author (batch_id, person_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 13. confirmation_history (batch_id, person_id) -> batch_author
ALTER TABLE confirmation_history DROP FOREIGN KEY fk_confirmation_history_batch_author;
ALTER TABLE confirmation_history ADD CONSTRAINT fk_confirmation_history_batch_author FOREIGN KEY (batch_id, person_id) REFERENCES batch_author (batch_id, person_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 14. institute.leader_person_id（原 SET NULL）
ALTER TABLE institute DROP FOREIGN KEY fk_institute_leader_person_id;
ALTER TABLE institute ADD CONSTRAINT fk_institute_leader_person_id FOREIGN KEY (leader_person_id) REFERENCES person (person_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 15. person_role.institute_id（原 SET NULL）
ALTER TABLE person_role DROP FOREIGN KEY fk_person_role_institute_id;
ALTER TABLE person_role ADD CONSTRAINT fk_person_role_institute_id FOREIGN KEY (institute_id) REFERENCES institute (institute_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 16. person_role.granted_by_person_id（原 SET NULL）
ALTER TABLE person_role DROP FOREIGN KEY fk_person_role_granted_by_person_id;
ALTER TABLE person_role ADD CONSTRAINT fk_person_role_granted_by_person_id FOREIGN KEY (granted_by_person_id) REFERENCES person (person_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 17. submission.accepted_by_person_id（原 SET NULL）
ALTER TABLE submission DROP FOREIGN KEY fk_submission_accepted_by_person_id;
ALTER TABLE submission ADD CONSTRAINT fk_submission_accepted_by_person_id FOREIGN KEY (accepted_by_person_id) REFERENCES person (person_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 18. submission.reviewer_person_id（原 SET NULL）
ALTER TABLE submission DROP FOREIGN KEY fk_submission_reviewer_person_id;
ALTER TABLE submission ADD CONSTRAINT fk_submission_reviewer_person_id FOREIGN KEY (reviewer_person_id) REFERENCES person (person_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 19. access_request.decided_by_person_id（原 SET NULL）
ALTER TABLE access_request DROP FOREIGN KEY fk_access_request_decided_by_person_id;
ALTER TABLE access_request ADD CONSTRAINT fk_access_request_decided_by_person_id FOREIGN KEY (decided_by_person_id) REFERENCES person (person_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 20. operation_log.operator_account_id（原 SET NULL）
ALTER TABLE operation_log DROP FOREIGN KEY fk_operation_log_operator_account_id;
ALTER TABLE operation_log ADD CONSTRAINT fk_operation_log_operator_account_id FOREIGN KEY (operator_account_id) REFERENCES account (account_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 21. operation_log.operator_person_id（原 SET NULL）
ALTER TABLE operation_log DROP FOREIGN KEY fk_operation_log_operator_person_id;
ALTER TABLE operation_log ADD CONSTRAINT fk_operation_log_operator_person_id FOREIGN KEY (operator_person_id) REFERENCES person (person_id) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 验收：应返回 53 行，且 DELETE_RULE 全部为 RESTRICT
-- SELECT DELETE_RULE, COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
--  WHERE CONSTRAINT_SCHEMA = 'paper_submission' GROUP BY DELETE_RULE;
