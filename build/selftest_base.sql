-- 约束自检用的最小数据集（仅用于验证，不进入交付物）
INSERT INTO institute (code, name) VALUES ('I01', '示例研究所');
INSERT INTO person (institute_id, staff_no, name, person_type, title) VALUES
 (1,'S001','张负责人','INTERNAL','研究员'),
 (1,'S002','李内部','INTERNAL','副研究员'),
 (1,'S003','王内部','INTERNAL','助理研究员'),
 (1,'E001','赵外部','EXTERNAL','教授');
INSERT INTO paper (institute_id, owner_person_id, title, public_level) VALUES (1, 1, '示例论文：面向科研数据汇交的版本追溯方法', 'INSTITUTE');
INSERT INTO paper_author (paper_id, person_id, author_order, is_corresponding, author_type) VALUES
 (1,1,1,1,'INTERNAL'),(1,2,2,0,'INTERNAL'),(1,3,3,0,'INTERNAL'),(1,4,4,0,'EXTERNAL');
INSERT INTO material (paper_id, material_type, name, created_by_person_id) VALUES (1,'PAPER_DRAFT','论文初稿',1);
INSERT INTO material_version (material_id, version_no, file_name, file_format, storage_key, sha256, uploader_person_id)
 VALUES (1,1,'draft-v1.pdf','pdf','2026/B001/draft-v1.pdf',REPEAT('a',64),1);
INSERT INTO submission_batch (paper_id, batch_no, initiator_person_id, status, opened_at) VALUES (1,1,1,'DRAFT',NOW());
INSERT INTO batch_paper_snapshot (batch_id, title, public_level, paper_version_id) VALUES (1,'示例论文：面向科研数据汇交的版本追溯方法','INSTITUTE',1);
INSERT INTO batch_author (batch_id, person_id, author_order, is_corresponding, author_type) VALUES
 (1,1,1,1,'INTERNAL'),(1,2,2,0,'INTERNAL'),(1,3,3,0,'INTERNAL'),(1,4,4,0,'EXTERNAL');
UPDATE submission_batch SET status='PENDING_AUTHORS' WHERE batch_id=1;
