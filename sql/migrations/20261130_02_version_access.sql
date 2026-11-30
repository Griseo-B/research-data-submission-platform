-- =============================================================================
-- 迁移 02：material_version 增加版本级访问级别
-- 语义：PUBLIC 只表示“下载免 grant”，仍受 paper.public_level 发现上限约束；
--       RESTRICTED 需要 access_grant；版本只增不改。
-- 回填：论文最终稿、结果、图表、说明文件设 PUBLIC，其余 RESTRICTED。
--       材料类型必须使用 schema 的 PAPER_PUBLISHED（不是旧原型的 PAPER_FINAL）。
-- =============================================================================

SET NAMES utf8mb4;

ALTER TABLE material_version
  ADD COLUMN access_level VARCHAR(20) NOT NULL DEFAULT 'RESTRICTED'
    COMMENT '版本访问级别' AFTER change_note;

UPDATE material_version mv
  JOIN material m ON m.material_id = mv.material_id
   SET mv.access_level = 'PUBLIC'
 WHERE m.material_type IN ('PAPER_PUBLISHED', 'RESULT', 'FIGURE', 'README');

ALTER TABLE material_version
  ADD CONSTRAINT ck_material_version_access_level
    CHECK (access_level IN ('PUBLIC', 'RESTRICTED')),
  ADD KEY idx_material_version_material_id_access_level (material_id, access_level);

-- 验收：PUBLIC 4 / RESTRICTED 6（demo 数据集）
-- SELECT access_level, COUNT(*) FROM material_version GROUP BY access_level;
