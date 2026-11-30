-- =============================================================================
-- 迁移 01 回滚：恢复 21 条外键的原始删除策略
-- 警告：仅开发库可用。恢复 CASCADE/SET NULL 会重新引入“删除父行静默
--       销毁历史”的风险，生产库不要执行。
-- =============================================================================

SET NAMES utf8mb4;
SET lock_wait_timeout = 10;

ALTER TABLE paper_author DROP FOREIGN KEY fk_paper_author_paper_id;
ALTER TABLE paper_author ADD CONSTRAINT fk_paper_author_paper_id FOREIGN KEY (paper_id) REFERENCES paper (paper_id) ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE paper_maintainer DROP FOREIGN KEY fk_paper_maintainer_paper_id;
ALTER TABLE paper_maintainer ADD CONSTRAINT fk_paper_maintainer_paper_id FOREIGN KEY (paper_id) REFERENCES paper (paper_id) ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE material DROP FOREIGN KEY fk_material_paper_id;
ALTER TABLE material ADD CONSTRAINT fk_material_paper_id FOREIGN KEY (paper_id) REFERENCES paper (paper_id) ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE material_version DROP FOREIGN KEY fk_material_version_material_id;
ALTER TABLE material_version ADD CONSTRAINT fk_material_version_material_id FOREIGN KEY (material_id) REFERENCES material (material_id) ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE batch_paper_snapshot DROP FOREIGN KEY fk_batch_paper_snapshot_batch_id;
ALTER TABLE batch_paper_snapshot ADD CONSTRAINT fk_batch_paper_snapshot_batch_id FOREIGN KEY (batch_id) REFERENCES submission_batch (batch_id) ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE batch_author DROP FOREIGN KEY fk_batch_author_batch_id;
ALTER TABLE batch_author ADD CONSTRAINT fk_batch_author_batch_id FOREIGN KEY (batch_id) REFERENCES submission_batch (batch_id) ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE batch_material DROP FOREIGN KEY fk_batch_material_batch_id;
ALTER TABLE batch_material ADD CONSTRAINT fk_batch_material_batch_id FOREIGN KEY (batch_id) REFERENCES submission_batch (batch_id) ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE batch_experiment DROP FOREIGN KEY fk_batch_experiment_batch_id;
ALTER TABLE batch_experiment ADD CONSTRAINT fk_batch_experiment_batch_id FOREIGN KEY (batch_id) REFERENCES submission_batch (batch_id) ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE experiment DROP FOREIGN KEY fk_experiment_paper_id;
ALTER TABLE experiment ADD CONSTRAINT fk_experiment_paper_id FOREIGN KEY (paper_id) REFERENCES paper (paper_id) ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE experiment_run DROP FOREIGN KEY fk_experiment_run_experiment_id;
ALTER TABLE experiment_run ADD CONSTRAINT fk_experiment_run_experiment_id FOREIGN KEY (experiment_id) REFERENCES experiment (experiment_id) ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE experiment_result DROP FOREIGN KEY fk_experiment_result_run_id;
ALTER TABLE experiment_result ADD CONSTRAINT fk_experiment_result_run_id FOREIGN KEY (run_id) REFERENCES experiment_run (run_id) ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE author_confirmation DROP FOREIGN KEY fk_author_confirmation_batch_author;
ALTER TABLE author_confirmation ADD CONSTRAINT fk_author_confirmation_batch_author FOREIGN KEY (batch_id, person_id) REFERENCES batch_author (batch_id, person_id) ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE confirmation_history DROP FOREIGN KEY fk_confirmation_history_batch_author;
ALTER TABLE confirmation_history ADD CONSTRAINT fk_confirmation_history_batch_author FOREIGN KEY (batch_id, person_id) REFERENCES batch_author (batch_id, person_id) ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE institute DROP FOREIGN KEY fk_institute_leader_person_id;
ALTER TABLE institute ADD CONSTRAINT fk_institute_leader_person_id FOREIGN KEY (leader_person_id) REFERENCES person (person_id) ON DELETE SET NULL ON UPDATE RESTRICT;

ALTER TABLE person_role DROP FOREIGN KEY fk_person_role_institute_id;
ALTER TABLE person_role ADD CONSTRAINT fk_person_role_institute_id FOREIGN KEY (institute_id) REFERENCES institute (institute_id) ON DELETE SET NULL ON UPDATE RESTRICT;

ALTER TABLE person_role DROP FOREIGN KEY fk_person_role_granted_by_person_id;
ALTER TABLE person_role ADD CONSTRAINT fk_person_role_granted_by_person_id FOREIGN KEY (granted_by_person_id) REFERENCES person (person_id) ON DELETE SET NULL ON UPDATE RESTRICT;

ALTER TABLE submission DROP FOREIGN KEY fk_submission_accepted_by_person_id;
ALTER TABLE submission ADD CONSTRAINT fk_submission_accepted_by_person_id FOREIGN KEY (accepted_by_person_id) REFERENCES person (person_id) ON DELETE SET NULL ON UPDATE RESTRICT;

ALTER TABLE submission DROP FOREIGN KEY fk_submission_reviewer_person_id;
ALTER TABLE submission ADD CONSTRAINT fk_submission_reviewer_person_id FOREIGN KEY (reviewer_person_id) REFERENCES person (person_id) ON DELETE SET NULL ON UPDATE RESTRICT;

ALTER TABLE access_request DROP FOREIGN KEY fk_access_request_decided_by_person_id;
ALTER TABLE access_request ADD CONSTRAINT fk_access_request_decided_by_person_id FOREIGN KEY (decided_by_person_id) REFERENCES person (person_id) ON DELETE SET NULL ON UPDATE RESTRICT;

ALTER TABLE operation_log DROP FOREIGN KEY fk_operation_log_operator_account_id;
ALTER TABLE operation_log ADD CONSTRAINT fk_operation_log_operator_account_id FOREIGN KEY (operator_account_id) REFERENCES account (account_id) ON DELETE SET NULL ON UPDATE RESTRICT;

ALTER TABLE operation_log DROP FOREIGN KEY fk_operation_log_operator_person_id;
ALTER TABLE operation_log ADD CONSTRAINT fk_operation_log_operator_person_id FOREIGN KEY (operator_person_id) REFERENCES person (person_id) ON DELETE SET NULL ON UPDATE RESTRICT;
