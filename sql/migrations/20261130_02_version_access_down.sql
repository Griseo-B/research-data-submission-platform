-- =============================================================================
-- 迁移 02 回滚：删除版本级访问级别
-- 警告：会丢失 access_level 数据；仅开发/回滚演练使用。
-- =============================================================================

SET NAMES utf8mb4;

ALTER TABLE material_version
  DROP INDEX idx_material_version_material_id_access_level,
  DROP CHECK ck_material_version_access_level,
  DROP COLUMN access_level;
