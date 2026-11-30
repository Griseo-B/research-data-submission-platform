-- =============================================================================
-- 科研论文原始数据汇交管理平台  数据库建表脚本（逻辑结构 + 物理结构）
-- 目标数据库 : MySQL 8.0.16 及以上（依赖 CHECK 约束、生成列、窗口函数）
-- 字符集     : utf8mb4 / utf8mb4_0900_ai_ci
-- 执行顺序   : 1) 建库建表  2) 外键  3) 视图  4) 参考数据
-- 对象统计   : 24 张表 / 205 个字段 / 53 个外键 / 28 个 CHECK / 2 个视图
-- 生成方式   : build/gen_ddl.py 读取 build/spec_model.py 自动生成，请勿手工修改
-- =============================================================================

-- ---------- 1. 建库 ----------------------------------------------------------
-- CREATE DATABASE IF NOT EXISTS srhd DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
-- USE srhd;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ---------- 表：研究所（institute）----------------------------------------
CREATE TABLE `institute` (
  `institute_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '研究所ID',
  `code` VARCHAR(32) NOT NULL COMMENT '研究所代码',
  `name` VARCHAR(100) NOT NULL COMMENT '研究所名称',
  `intro` VARCHAR(500) COMMENT '简介',
  `leader_person_id` BIGINT UNSIGNED COMMENT '负责人（人员ID）',
  `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT '状态',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`institute_id`),
  UNIQUE KEY `uk_institute_code` (`code`),
  UNIQUE KEY `uk_institute_name` (`name`),
  CONSTRAINT `ck_institute_status` CHECK (`status` IN ('ACTIVE', 'CLOSED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='研究所';

-- ---------- 表：人员（person）------------------------------------------
CREATE TABLE `person` (
  `person_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '人员ID',
  `institute_id` BIGINT UNSIGNED NOT NULL COMMENT '所属研究所ID',
  `staff_no` VARCHAR(32) NOT NULL COMMENT '工号/学号',
  `name` VARCHAR(50) NOT NULL COMMENT '姓名',
  `person_type` VARCHAR(20) NOT NULL DEFAULT 'INTERNAL' COMMENT '人员类别',
  `title` VARCHAR(50) COMMENT '职称/年级',
  `email` VARCHAR(120) COMMENT '联系邮箱',
  `phone` VARCHAR(30) COMMENT '联系电话',
  `join_date` DATE COMMENT '加入日期',
  `leave_date` DATE COMMENT '离所日期',
  `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' COMMENT '在所状态',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`person_id`),
  UNIQUE KEY `uk_person_institute_id_staff_no` (`institute_id`, `staff_no`),
  KEY `idx_person_institute_id_status` (`institute_id`, `status`),
  CONSTRAINT `ck_person_person_type` CHECK (`person_type` IN ('INTERNAL', 'EXTERNAL')),
  CONSTRAINT `ck_person_status` CHECK (`status` IN ('ACTIVE', 'LEFT')),
  CONSTRAINT `ck_leave_after_join` CHECK (leave_date IS NULL OR join_date IS NULL OR leave_date >= join_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='人员';

-- ---------- 表：账号（account）------------------------------------------
CREATE TABLE `account` (
  `account_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '账号ID',
  `person_id` BIGINT UNSIGNED NOT NULL COMMENT '绑定人员ID',
  `login_name` VARCHAR(64) NOT NULL COMMENT '登录名',
  `password_hash` VARCHAR(255) NOT NULL COMMENT '口令散列（bcrypt）',
  `status` VARCHAR(20) NOT NULL DEFAULT 'ENABLED' COMMENT '状态',
  `last_login_at` DATETIME COMMENT '最近登录时间',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`account_id`),
  UNIQUE KEY `uk_account_person_id` (`person_id`),
  UNIQUE KEY `uk_account_login_name` (`login_name`),
  CONSTRAINT `ck_account_status` CHECK (`status` IN ('ENABLED', 'DISABLED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='账号';

-- ---------- 表：角色（role）------------------------------------------
CREATE TABLE `role` (
  `role_code` VARCHAR(32) NOT NULL COMMENT '角色代码',
  `role_name` VARCHAR(50) NOT NULL COMMENT '角色名称',
  `description` VARCHAR(200) COMMENT '职责说明',
  PRIMARY KEY (`role_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='角色';

-- ---------- 表：人员角色（person_role）--------------------------------------
CREATE TABLE `person_role` (
  `person_role_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '人员角色ID',
  `person_id` BIGINT UNSIGNED NOT NULL COMMENT '人员ID',
  `role_code` VARCHAR(32) NOT NULL COMMENT '角色代码',
  `institute_id` BIGINT UNSIGNED COMMENT '授权范围（研究所ID）',
  `granted_by_person_id` BIGINT UNSIGNED COMMENT '授予人ID',
  `granted_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '授予时间',
  `revoked_at` DATETIME COMMENT '撤销时间',
  `revoke_reason` VARCHAR(200) COMMENT '撤销原因',
  `active_role` TINYINT GENERATED ALWAYS AS (IF(revoked_at IS NULL, 1, NULL)) STORED COMMENT '有效标识（生成列）',
  PRIMARY KEY (`person_role_id`),
  UNIQUE KEY `uk_person_role_person_id_role_code_active_role` (`person_id`, `role_code`, `active_role`),
  KEY `idx_person_role_role_code` (`role_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='人员角色';

-- ---------- 表：论文（paper）------------------------------------------
CREATE TABLE `paper` (
  `paper_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '论文ID',
  `institute_id` BIGINT UNSIGNED NOT NULL COMMENT '主管研究所ID',
  `owner_person_id` BIGINT UNSIGNED NOT NULL COMMENT '负责人（人员ID）',
  `title` VARCHAR(300) NOT NULL COMMENT '论文标题',
  `abstract` TEXT COMMENT '摘要',
  `keywords` VARCHAR(300) COMMENT '关键词',
  `research_field` VARCHAR(100) COMMENT '研究方向',
  `venue` VARCHAR(200) COMMENT '投稿期刊/会议',
  `submission_status` VARCHAR(30) NOT NULL DEFAULT 'DRAFT' COMMENT '投稿状态',
  `doi` VARCHAR(100) COMMENT 'DOI',
  `public_level` VARCHAR(20) NOT NULL DEFAULT 'INSTITUTE' COMMENT '公开级别',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`paper_id`),
  UNIQUE KEY `uk_paper_doi` (`doi`),
  KEY `idx_paper_institute_id_owner_person_id` (`institute_id`, `owner_person_id`),
  CONSTRAINT `ck_paper_submission_status` CHECK (`submission_status` IN ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED', 'PUBLISHED', 'REJECTED')),
  CONSTRAINT `ck_paper_public_level` CHECK (`public_level` IN ('PUBLIC', 'INSTITUTE', 'PROJECT', 'PRIVATE'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='论文';

-- ---------- 表：论文作者（paper_author）--------------------------------------
CREATE TABLE `paper_author` (
  `paper_author_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '论文作者ID',
  `paper_id` BIGINT UNSIGNED NOT NULL COMMENT '论文ID',
  `person_id` BIGINT UNSIGNED NOT NULL COMMENT '人员ID',
  `author_order` INT NOT NULL COMMENT '作者顺序',
  `is_corresponding` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否通讯作者',
  `affiliation` VARCHAR(200) COMMENT '单位',
  `author_type` VARCHAR(20) NOT NULL DEFAULT 'INTERNAL' COMMENT '作者类型',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  PRIMARY KEY (`paper_author_id`),
  UNIQUE KEY `uk_paper_author_paper_id_person_id` (`paper_id`, `person_id`),
  UNIQUE KEY `uk_paper_author_paper_id_author_order` (`paper_id`, `author_order`),
  KEY `idx_paper_author_person_id` (`person_id`),
  CONSTRAINT `ck_paper_author_author_type` CHECK (`author_type` IN ('INTERNAL', 'EXTERNAL')),
  CONSTRAINT `ck_order_positive` CHECK (author_order >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='论文作者';

-- ---------- 表：维护成员授权（paper_maintainer）----------------------------------
CREATE TABLE `paper_maintainer` (
  `paper_maintainer_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '授权ID',
  `paper_id` BIGINT UNSIGNED NOT NULL COMMENT '论文ID',
  `person_id` BIGINT UNSIGNED NOT NULL COMMENT '被授权人员ID',
  `scope` VARCHAR(20) NOT NULL DEFAULT 'ALL' COMMENT '授权范围',
  `granted_by_person_id` BIGINT UNSIGNED NOT NULL COMMENT '授予人（负责人）ID',
  `granted_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '授予时间',
  `revoked_at` DATETIME COMMENT '撤销时间',
  PRIMARY KEY (`paper_maintainer_id`),
  UNIQUE KEY `uk_paper_maintainer_paper_id_person_id` (`paper_id`, `person_id`),
  KEY `idx_paper_maintainer_person_id` (`person_id`),
  CONSTRAINT `ck_paper_maintainer_scope` CHECK (`scope` IN ('MATERIAL', 'EXPERIMENT', 'ALL'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='维护成员授权';

-- ---------- 表：科研材料（material）--------------------------------------
CREATE TABLE `material` (
  `material_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '材料ID',
  `paper_id` BIGINT UNSIGNED NOT NULL COMMENT '所属论文ID',
  `material_type` VARCHAR(30) NOT NULL COMMENT '材料类型',
  `name` VARCHAR(200) NOT NULL COMMENT '材料名称',
  `description` VARCHAR(500) COMMENT '说明',
  `created_by_person_id` BIGINT UNSIGNED NOT NULL COMMENT '创建人ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`material_id`),
  UNIQUE KEY `uk_material_paper_id_name` (`paper_id`, `name`),
  KEY `idx_material_material_type` (`material_type`),
  CONSTRAINT `ck_material_material_type` CHECK (`material_type` IN ('PAPER_DRAFT', 'PAPER_SUBMITTED', 'PAPER_REVISED', 'PAPER_ACCEPTED', 'PAPER_PUBLISHED', 'CODE', 'RAW_DATA', 'DATA_DICT', 'CONFIG', 'LOG', 'RESULT', 'FIGURE', 'README'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='科研材料';

-- ---------- 表：材料版本（material_version）--------------------------------------
CREATE TABLE `material_version` (
  `version_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '版本ID',
  `material_id` BIGINT UNSIGNED NOT NULL COMMENT '材料ID',
  `version_no` INT NOT NULL COMMENT '版本号',
  `file_name` VARCHAR(255) NOT NULL COMMENT '文件名',
  `file_format` VARCHAR(20) NOT NULL COMMENT '格式',
  `file_size` BIGINT UNSIGNED COMMENT '大小（字节）',
  `storage_key` VARCHAR(300) NOT NULL COMMENT '存储标识',
  `sha256` CHAR(64) NOT NULL COMMENT 'SHA-256 摘要',
  `uploader_person_id` BIGINT UNSIGNED NOT NULL COMMENT '上传人ID',
  `uploaded_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '上传时间',
  `change_note` VARCHAR(500) COMMENT '修改说明',
  `access_level` VARCHAR(20) NOT NULL DEFAULT 'RESTRICTED' COMMENT '版本访问级别',
  PRIMARY KEY (`version_id`),
  UNIQUE KEY `uk_material_version_material_id_version_no` (`material_id`, `version_no`),
  UNIQUE KEY `uk_material_version_storage_key` (`storage_key`),
  KEY `idx_material_version_sha256` (`sha256`),
  KEY `idx_material_version_material_id_access_level` (`material_id`, `access_level`),
  CONSTRAINT `ck_version_positive` CHECK (version_no >= 1),
  CONSTRAINT `ck_material_version_access_level` CHECK (`access_level` IN ('PUBLIC', 'RESTRICTED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='材料版本';

-- ---------- 表：汇交批次（submission_batch）--------------------------------------
CREATE TABLE `submission_batch` (
  `batch_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '批次ID',
  `paper_id` BIGINT UNSIGNED NOT NULL COMMENT '论文ID',
  `batch_no` INT NOT NULL COMMENT '批次序号（第几轮）',
  `initiator_person_id` BIGINT UNSIGNED NOT NULL COMMENT '发起人ID',
  `status` VARCHAR(30) NOT NULL DEFAULT 'DRAFT' COMMENT '批次状态',
  `opened_at` DATETIME COMMENT '进入确认时间',
  `submitted_at` DATETIME COMMENT '提交审核时间',
  `closed_at` DATETIME COMMENT '结束时间',
  `close_reason` VARCHAR(200) COMMENT '结束原因',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `active_paper_id` BIGINT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status IN ('DRAFT','PENDING_AUTHORS','AUTHORS_CONFIRMED','PENDING_REVIEW','IN_REVIEW') THEN paper_id END) STORED COMMENT '未结束标识（生成列）',
  PRIMARY KEY (`batch_id`),
  UNIQUE KEY `uk_submission_batch_paper_id_batch_no` (`paper_id`, `batch_no`),
  UNIQUE KEY `uk_submission_batch_active_paper_id` (`active_paper_id`),
  KEY `idx_submission_batch_status` (`status`),
  CONSTRAINT `ck_submission_batch_status` CHECK (`status` IN ('DRAFT', 'PENDING_AUTHORS', 'AUTHORS_CONFIRMED', 'PENDING_REVIEW', 'IN_REVIEW', 'OBJECTION', 'REJECTED', 'WITHDRAWN', 'ARCHIVED')),
  CONSTRAINT `ck_batch_no` CHECK (batch_no >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='汇交批次';

-- ---------- 表：批次论文快照（batch_paper_snapshot）----------------------------------
CREATE TABLE `batch_paper_snapshot` (
  `batch_id` BIGINT UNSIGNED NOT NULL COMMENT '批次ID',
  `title` VARCHAR(300) NOT NULL COMMENT '论文标题（快照）',
  `abstract` TEXT COMMENT '摘要（快照）',
  `keywords` VARCHAR(300) COMMENT '关键词（快照）',
  `venue` VARCHAR(200) COMMENT '期刊/会议（快照）',
  `doi` VARCHAR(100) COMMENT 'DOI（快照）',
  `public_level` VARCHAR(20) NOT NULL COMMENT '公开级别（快照）',
  `paper_version_id` BIGINT UNSIGNED NOT NULL COMMENT '论文版本ID（材料版本）',
  `frozen_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '冻结时间',
  PRIMARY KEY (`batch_id`),
  CONSTRAINT `ck_batch_paper_snapshot_public_level` CHECK (`public_level` IN ('PUBLIC', 'INSTITUTE', 'PROJECT', 'PRIVATE'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='批次论文快照';

-- ---------- 表：批次作者名单（batch_author）----------------------------------
CREATE TABLE `batch_author` (
  `batch_id` BIGINT UNSIGNED NOT NULL COMMENT '批次ID',
  `person_id` BIGINT UNSIGNED NOT NULL COMMENT '人员ID',
  `author_order` INT NOT NULL COMMENT '作者顺序（快照）',
  `is_corresponding` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否通讯作者',
  `author_type` VARCHAR(20) NOT NULL COMMENT '作者类型',
  `affiliation` VARCHAR(200) COMMENT '单位',
  PRIMARY KEY (`batch_id`, `person_id`),
  UNIQUE KEY `uk_batch_author_batch_id_author_order` (`batch_id`, `author_order`),
  KEY `idx_batch_author_person_id` (`person_id`),
  CONSTRAINT `ck_batch_author_author_type` CHECK (`author_type` IN ('INTERNAL', 'EXTERNAL')),
  CONSTRAINT `ck_ba_order` CHECK (author_order >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='批次作者名单';

-- ---------- 表：批次材料清单（batch_material）----------------------------------
CREATE TABLE `batch_material` (
  `batch_material_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '清单ID',
  `batch_id` BIGINT UNSIGNED NOT NULL COMMENT '批次ID',
  `material_id` BIGINT UNSIGNED NOT NULL COMMENT '材料ID',
  `version_id` BIGINT UNSIGNED NOT NULL COMMENT '材料版本ID',
  `material_type` VARCHAR(30) NOT NULL COMMENT '材料类型（冗余）',
  `version_no` INT NOT NULL COMMENT '版本号（冗余）',
  PRIMARY KEY (`batch_material_id`),
  UNIQUE KEY `uk_batch_material_batch_id_version_id` (`batch_id`, `version_id`),
  KEY `idx_batch_material_material_id` (`material_id`),
  CONSTRAINT `ck_batch_material_material_type` CHECK (`material_type` IN ('PAPER_DRAFT', 'PAPER_SUBMITTED', 'PAPER_REVISED', 'PAPER_ACCEPTED', 'PAPER_PUBLISHED', 'CODE', 'RAW_DATA', 'DATA_DICT', 'CONFIG', 'LOG', 'RESULT', 'FIGURE', 'README'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='批次材料清单';

-- ---------- 表：批次实验快照（batch_experiment）----------------------------------
CREATE TABLE `batch_experiment` (
  `batch_experiment_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '快照ID',
  `batch_id` BIGINT UNSIGNED NOT NULL COMMENT '批次ID',
  `run_id` BIGINT UNSIGNED NOT NULL COMMENT '实验运行ID',
  `params_snapshot` TEXT NOT NULL COMMENT '参数快照',
  `hw_env_snapshot` VARCHAR(300) COMMENT '硬件环境快照',
  `sw_env_snapshot` VARCHAR(300) COMMENT '软件环境快照',
  PRIMARY KEY (`batch_experiment_id`),
  UNIQUE KEY `uk_batch_experiment_batch_id_run_id` (`batch_id`, `run_id`),
  KEY `idx_batch_experiment_run_id` (`run_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='批次实验快照';

-- ---------- 表：作者确认（当前有效）（author_confirmation）--------------------------
CREATE TABLE `author_confirmation` (
  `batch_id` BIGINT UNSIGNED NOT NULL COMMENT '批次ID',
  `person_id` BIGINT UNSIGNED NOT NULL COMMENT '人员ID',
  `status` VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED' COMMENT '当前状态',
  `last_action_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '最近操作时间',
  `remark` VARCHAR(500) COMMENT '意见/异议理由',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '首次确认时间',
  PRIMARY KEY (`batch_id`, `person_id`),
  KEY `idx_author_confirmation_status` (`status`),
  CONSTRAINT `ck_author_confirmation_status` CHECK (`status` IN ('CONFIRMED', 'WITHDRAWN', 'OBJECTION'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='作者确认（当前有效）';

-- ---------- 表：确认操作历史（confirmation_history）----------------------------------
CREATE TABLE `confirmation_history` (
  `history_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '历史ID',
  `batch_id` BIGINT UNSIGNED NOT NULL COMMENT '批次ID',
  `person_id` BIGINT UNSIGNED NOT NULL COMMENT '人员ID',
  `action` VARCHAR(20) NOT NULL COMMENT '操作类型',
  `action_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '操作时间',
  `remark` VARCHAR(500) COMMENT '备注/理由',
  PRIMARY KEY (`history_id`),
  KEY `idx_confirmation_history_batch_id_person_id` (`batch_id`, `person_id`),
  CONSTRAINT `ck_confirmation_history_action` CHECK (`action` IN ('CONFIRM', 'WITHDRAW', 'OBJECT'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='确认操作历史';

-- ---------- 表：送审单（含审核结论）（submission）--------------------------
CREATE TABLE `submission` (
  `submission_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '送审单ID',
  `batch_id` BIGINT UNSIGNED NOT NULL COMMENT '批次ID',
  `submitter_person_id` BIGINT UNSIGNED NOT NULL COMMENT '提交人ID',
  `submitted_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '提交时间',
  `status` VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED' COMMENT '送审状态',
  `accepted_by_person_id` BIGINT UNSIGNED COMMENT '受理管理员ID',
  `accepted_at` DATETIME COMMENT '受理时间',
  `reviewer_person_id` BIGINT UNSIGNED COMMENT '审核管理员ID',
  `decision` VARCHAR(20) COMMENT '审核结论',
  `comment` VARCHAR(500) COMMENT '审核意见',
  `decided_at` DATETIME COMMENT '审核时间',
  PRIMARY KEY (`submission_id`),
  UNIQUE KEY `uk_submission_batch_id` (`batch_id`),
  KEY `idx_submission_status` (`status`),
  CONSTRAINT `ck_submission_status` CHECK (`status` IN ('SUBMITTED', 'ACCEPTED', 'DECIDED')),
  CONSTRAINT `ck_submission_decision` CHECK (`decision` IN ('APPROVE', 'REJECT')),
  CONSTRAINT `ck_reject_comment` CHECK (decision IS NULL OR decision = 'APPROVE' OR comment IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='送审单（含审核结论）';

-- ---------- 表：实验任务（experiment）--------------------------------------
CREATE TABLE `experiment` (
  `experiment_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '实验任务ID',
  `paper_id` BIGINT UNSIGNED NOT NULL COMMENT '所属论文ID',
  `title` VARCHAR(200) NOT NULL COMMENT '实验名称',
  `purpose` TEXT COMMENT '实验目的',
  `plan` TEXT COMMENT '实验方案',
  `metrics` VARCHAR(500) COMMENT '评价指标',
  `created_by_person_id` BIGINT UNSIGNED NOT NULL COMMENT '登记人ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`experiment_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='实验任务';

-- ---------- 表：实验运行（experiment_run）--------------------------------------
CREATE TABLE `experiment_run` (
  `run_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '运行ID',
  `experiment_id` BIGINT UNSIGNED NOT NULL COMMENT '实验任务ID',
  `code_version_id` BIGINT UNSIGNED COMMENT '代码版本ID',
  `data_version_id` BIGINT UNSIGNED COMMENT '数据版本ID',
  `log_version_id` BIGINT UNSIGNED COMMENT '日志版本ID',
  `param_text` TEXT COMMENT '运行参数',
  `hw_env` VARCHAR(300) COMMENT '硬件环境',
  `sw_env` VARCHAR(300) COMMENT '软件环境（含关键软件版本）',
  `started_at` DATETIME NOT NULL COMMENT '开始时间',
  `ended_at` DATETIME COMMENT '结束时间',
  `run_status` VARCHAR(20) NOT NULL DEFAULT 'RUNNING' COMMENT '运行状态',
  `operator_person_id` BIGINT UNSIGNED NOT NULL COMMENT '操作人ID',
  PRIMARY KEY (`run_id`),
  KEY `idx_experiment_run_code_version_id` (`code_version_id`),
  KEY `idx_experiment_run_data_version_id` (`data_version_id`),
  CONSTRAINT `ck_experiment_run_run_status` CHECK (`run_status` IN ('RUNNING', 'SUCCESS', 'FAILED')),
  CONSTRAINT `ck_run_time` CHECK (ended_at IS NULL OR ended_at >= started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='实验运行';

-- ---------- 表：实验结果（experiment_result）--------------------------------------
CREATE TABLE `experiment_result` (
  `result_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '结果ID',
  `run_id` BIGINT UNSIGNED NOT NULL COMMENT '运行ID',
  `result_version_id` BIGINT UNSIGNED NOT NULL COMMENT '结果文件版本ID',
  `metric_summary` VARCHAR(300) COMMENT '指标摘要',
  `figure_no` VARCHAR(50) COMMENT '论文图表编号',
  `conclusion` VARCHAR(500) COMMENT '结论说明',
  PRIMARY KEY (`result_id`),
  UNIQUE KEY `uk_experiment_result_run_id_result_version_id` (`run_id`, `result_version_id`),
  KEY `idx_experiment_result_result_version_id` (`result_version_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='实验结果';

-- ---------- 表：访问申请（access_request）--------------------------------------
CREATE TABLE `access_request` (
  `request_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '申请ID',
  `applicant_person_id` BIGINT UNSIGNED NOT NULL COMMENT '申请人ID',
  `version_id` BIGINT UNSIGNED NOT NULL COMMENT '申请的材料版本ID',
  `reason` VARCHAR(500) NOT NULL COMMENT '申请理由',
  `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING' COMMENT '申请状态',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '申请时间',
  `decided_by_person_id` BIGINT UNSIGNED COMMENT '审批人ID',
  `decided_at` DATETIME COMMENT '审批时间',
  `decision_note` VARCHAR(500) COMMENT '审批意见',
  PRIMARY KEY (`request_id`),
  KEY `idx_access_request_status` (`status`),
  KEY `idx_access_request_version_id` (`version_id`),
  CONSTRAINT `ck_access_request_status` CHECK (`status` IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='访问申请';

-- ---------- 表：访问授权（access_grant）--------------------------------------
CREATE TABLE `access_grant` (
  `grant_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '授权ID',
  `request_id` BIGINT UNSIGNED NOT NULL COMMENT '访问申请ID',
  `version_id` BIGINT UNSIGNED NOT NULL COMMENT '材料版本ID',
  `granted_person_id` BIGINT UNSIGNED NOT NULL COMMENT '被授权人员ID',
  `approved_by_person_id` BIGINT UNSIGNED NOT NULL COMMENT '审批人ID',
  `approved_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '审批时间',
  `valid_from` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '生效时间',
  `valid_to` DATETIME COMMENT '失效时间',
  `revoked_at` DATETIME COMMENT '撤销时间',
  `download_count` INT NOT NULL DEFAULT 0 COMMENT '下载次数',
  PRIMARY KEY (`grant_id`),
  UNIQUE KEY `uk_access_grant_request_id` (`request_id`),
  KEY `idx_access_grant_version_id` (`version_id`),
  KEY `idx_access_grant_granted_person_id` (`granted_person_id`),
  CONSTRAINT `ck_grant_valid` CHECK (valid_to IS NULL OR valid_to >= valid_from)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='访问授权';

-- ---------- 表：操作日志（operation_log）--------------------------------------
CREATE TABLE `operation_log` (
  `log_id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '日志ID',
  `operator_account_id` BIGINT UNSIGNED COMMENT '操作账号ID',
  `operator_person_id` BIGINT UNSIGNED COMMENT '操作人员ID',
  `target_type` VARCHAR(50) NOT NULL COMMENT '对象类型',
  `target_id` BIGINT UNSIGNED COMMENT '对象ID',
  `action` VARCHAR(50) NOT NULL COMMENT '操作类型',
  `detail` JSON COMMENT '变更摘要',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '发生时间',
  PRIMARY KEY (`log_id`),
  KEY `idx_operation_log_target_type_target_id` (`target_type`, `target_id`),
  KEY `idx_operation_log_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='操作日志';

-- ---------- 2. 外键约束 ------------------------------------------------------
-- 统一在建表后添加，避免循环引用；53 个外键全部使用 ON DELETE RESTRICT / ON UPDATE RESTRICT，
-- 历史数据不得级联删除；删除父行必须先由业务把子行处理到可删除状态。

ALTER TABLE `institute` ADD CONSTRAINT `fk_institute_leader_person_id` FOREIGN KEY (`leader_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `person` ADD CONSTRAINT `fk_person_institute_id` FOREIGN KEY (`institute_id`) REFERENCES `institute` (`institute_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `account` ADD CONSTRAINT `fk_account_person_id` FOREIGN KEY (`person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `person_role` ADD CONSTRAINT `fk_person_role_person_id` FOREIGN KEY (`person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `person_role` ADD CONSTRAINT `fk_person_role_role_code` FOREIGN KEY (`role_code`) REFERENCES `role` (`role_code`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `person_role` ADD CONSTRAINT `fk_person_role_institute_id` FOREIGN KEY (`institute_id`) REFERENCES `institute` (`institute_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `person_role` ADD CONSTRAINT `fk_person_role_granted_by_person_id` FOREIGN KEY (`granted_by_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `paper` ADD CONSTRAINT `fk_paper_institute_id` FOREIGN KEY (`institute_id`) REFERENCES `institute` (`institute_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `paper` ADD CONSTRAINT `fk_paper_owner_person_id` FOREIGN KEY (`owner_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `paper_author` ADD CONSTRAINT `fk_paper_author_paper_id` FOREIGN KEY (`paper_id`) REFERENCES `paper` (`paper_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `paper_author` ADD CONSTRAINT `fk_paper_author_person_id` FOREIGN KEY (`person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `paper_maintainer` ADD CONSTRAINT `fk_paper_maintainer_paper_id` FOREIGN KEY (`paper_id`) REFERENCES `paper` (`paper_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `paper_maintainer` ADD CONSTRAINT `fk_paper_maintainer_person_id` FOREIGN KEY (`person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `paper_maintainer` ADD CONSTRAINT `fk_paper_maintainer_granted_by_person_id` FOREIGN KEY (`granted_by_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `material` ADD CONSTRAINT `fk_material_paper_id` FOREIGN KEY (`paper_id`) REFERENCES `paper` (`paper_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `material` ADD CONSTRAINT `fk_material_created_by_person_id` FOREIGN KEY (`created_by_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `material_version` ADD CONSTRAINT `fk_material_version_material_id` FOREIGN KEY (`material_id`) REFERENCES `material` (`material_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `material_version` ADD CONSTRAINT `fk_material_version_uploader_person_id` FOREIGN KEY (`uploader_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `submission_batch` ADD CONSTRAINT `fk_submission_batch_paper_id` FOREIGN KEY (`paper_id`) REFERENCES `paper` (`paper_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `submission_batch` ADD CONSTRAINT `fk_submission_batch_initiator_person_id` FOREIGN KEY (`initiator_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `batch_paper_snapshot` ADD CONSTRAINT `fk_batch_paper_snapshot_batch_id` FOREIGN KEY (`batch_id`) REFERENCES `submission_batch` (`batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `batch_paper_snapshot` ADD CONSTRAINT `fk_batch_paper_snapshot_paper_version_id` FOREIGN KEY (`paper_version_id`) REFERENCES `material_version` (`version_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `batch_author` ADD CONSTRAINT `fk_batch_author_batch_id` FOREIGN KEY (`batch_id`) REFERENCES `submission_batch` (`batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `batch_author` ADD CONSTRAINT `fk_batch_author_person_id` FOREIGN KEY (`person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `batch_material` ADD CONSTRAINT `fk_batch_material_batch_id` FOREIGN KEY (`batch_id`) REFERENCES `submission_batch` (`batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `batch_material` ADD CONSTRAINT `fk_batch_material_material_id` FOREIGN KEY (`material_id`) REFERENCES `material` (`material_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `batch_material` ADD CONSTRAINT `fk_batch_material_version_id` FOREIGN KEY (`version_id`) REFERENCES `material_version` (`version_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `batch_experiment` ADD CONSTRAINT `fk_batch_experiment_batch_id` FOREIGN KEY (`batch_id`) REFERENCES `submission_batch` (`batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `batch_experiment` ADD CONSTRAINT `fk_batch_experiment_run_id` FOREIGN KEY (`run_id`) REFERENCES `experiment_run` (`run_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `submission` ADD CONSTRAINT `fk_submission_batch_id` FOREIGN KEY (`batch_id`) REFERENCES `submission_batch` (`batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `submission` ADD CONSTRAINT `fk_submission_submitter_person_id` FOREIGN KEY (`submitter_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `submission` ADD CONSTRAINT `fk_submission_accepted_by_person_id` FOREIGN KEY (`accepted_by_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `submission` ADD CONSTRAINT `fk_submission_reviewer_person_id` FOREIGN KEY (`reviewer_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `experiment` ADD CONSTRAINT `fk_experiment_paper_id` FOREIGN KEY (`paper_id`) REFERENCES `paper` (`paper_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `experiment` ADD CONSTRAINT `fk_experiment_created_by_person_id` FOREIGN KEY (`created_by_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `experiment_run` ADD CONSTRAINT `fk_experiment_run_experiment_id` FOREIGN KEY (`experiment_id`) REFERENCES `experiment` (`experiment_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `experiment_run` ADD CONSTRAINT `fk_experiment_run_code_version_id` FOREIGN KEY (`code_version_id`) REFERENCES `material_version` (`version_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `experiment_run` ADD CONSTRAINT `fk_experiment_run_data_version_id` FOREIGN KEY (`data_version_id`) REFERENCES `material_version` (`version_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `experiment_run` ADD CONSTRAINT `fk_experiment_run_log_version_id` FOREIGN KEY (`log_version_id`) REFERENCES `material_version` (`version_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `experiment_run` ADD CONSTRAINT `fk_experiment_run_operator_person_id` FOREIGN KEY (`operator_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `experiment_result` ADD CONSTRAINT `fk_experiment_result_run_id` FOREIGN KEY (`run_id`) REFERENCES `experiment_run` (`run_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `experiment_result` ADD CONSTRAINT `fk_experiment_result_result_version_id` FOREIGN KEY (`result_version_id`) REFERENCES `material_version` (`version_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `access_request` ADD CONSTRAINT `fk_access_request_applicant_person_id` FOREIGN KEY (`applicant_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `access_request` ADD CONSTRAINT `fk_access_request_version_id` FOREIGN KEY (`version_id`) REFERENCES `material_version` (`version_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `access_request` ADD CONSTRAINT `fk_access_request_decided_by_person_id` FOREIGN KEY (`decided_by_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `access_grant` ADD CONSTRAINT `fk_access_grant_request_id` FOREIGN KEY (`request_id`) REFERENCES `access_request` (`request_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `access_grant` ADD CONSTRAINT `fk_access_grant_version_id` FOREIGN KEY (`version_id`) REFERENCES `material_version` (`version_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `access_grant` ADD CONSTRAINT `fk_access_grant_granted_person_id` FOREIGN KEY (`granted_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `access_grant` ADD CONSTRAINT `fk_access_grant_approved_by_person_id` FOREIGN KEY (`approved_by_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `operation_log` ADD CONSTRAINT `fk_operation_log_operator_account_id` FOREIGN KEY (`operator_account_id`) REFERENCES `account` (`account_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE `operation_log` ADD CONSTRAINT `fk_operation_log_operator_person_id` FOREIGN KEY (`operator_person_id`) REFERENCES `person` (`person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
-- 复合外键：确认记录必须对应本批次名单中的作者（任务书第六节第 2 条）
ALTER TABLE `author_confirmation` ADD CONSTRAINT `fk_author_confirmation_batch_author` FOREIGN KEY (`batch_id`, `person_id`) REFERENCES `batch_author` (`batch_id`, `person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
-- 复合外键：确认记录必须对应本批次名单中的作者（任务书第六节第 2 条）
ALTER TABLE `confirmation_history` ADD CONSTRAINT `fk_confirmation_history_batch_author` FOREIGN KEY (`batch_id`, `person_id`) REFERENCES `batch_author` (`batch_id`, `person_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

SET FOREIGN_KEY_CHECKS = 1;

-- ---------- 3. 视图 ----------------------------------------------------------
-- 汇交总览视图：任务书要求的“汇交总览视图”：一行一篇论文，展示当前批次、确认人数、作者总数、审核状态与最近更新时间。
DROP VIEW IF EXISTS `v_submission_overview`;
CREATE OR REPLACE VIEW v_submission_overview AS
SELECT p.paper_id                                          AS paper_id,
       p.title                                             AS paper_title,
       i.name                                              AS institute_name,
       per.name                                            AS owner_name,
       b.batch_id                                          AS batch_id,
       b.batch_no                                          AS batch_no,
       b.status                                            AS batch_status,
       (SELECT COUNT(*) FROM batch_author ba WHERE ba.batch_id = b.batch_id) AS author_total,
       (SELECT COUNT(*) FROM author_confirmation ac
         WHERE ac.batch_id = b.batch_id AND ac.status = 'CONFIRMED')          AS confirmed_total,
       (SELECT COUNT(*) FROM author_confirmation ac
         WHERE ac.batch_id = b.batch_id AND ac.status = 'OBJECTION')          AS objection_total,
       s.status                                            AS submission_status,
       s.decision                                          AS review_decision,
       b.submitted_at                                      AS submitted_at,
       GREATEST(COALESCE(b.updated_at, b.created_at), COALESCE(s.decided_at, b.created_at)) AS last_updated_at
  FROM paper p
  JOIN institute i ON i.institute_id = p.institute_id
  JOIN person    per ON per.person_id = p.owner_person_id
  LEFT JOIN submission_batch b
         ON b.paper_id = p.paper_id
        AND b.status IN ('DRAFT','PENDING_AUTHORS','AUTHORS_CONFIRMED','PENDING_REVIEW','IN_REVIEW')
  LEFT JOIN submission s ON s.batch_id = b.batch_id;

-- 批次确认进度视图：支撑“作者确认明细”“研究所未完成确认论文”两类查询与进度看板（已确认/总数/未确认/异议名单）。
DROP VIEW IF EXISTS `v_batch_confirmation_progress`;
CREATE OR REPLACE VIEW v_batch_confirmation_progress AS
SELECT b.batch_id,
       b.paper_id,
       b.batch_no,
       b.status                                   AS batch_status,
       COUNT(*)                                   AS author_total,
       SUM(CASE WHEN COALESCE(ac.status,'PENDING') = 'CONFIRMED' THEN 1 ELSE 0 END) AS confirmed_total,
       SUM(CASE WHEN COALESCE(ac.status,'PENDING') = 'OBJECTION' THEN 1 ELSE 0 END) AS objection_total,
       COUNT(*) - SUM(CASE WHEN COALESCE(ac.status,'PENDING') = 'CONFIRMED' THEN 1 ELSE 0 END) AS pending_total
  FROM submission_batch b
  JOIN batch_author ba ON ba.batch_id = b.batch_id
  LEFT JOIN author_confirmation ac
         ON ac.batch_id = ba.batch_id AND ac.person_id = ba.person_id
 GROUP BY b.batch_id, b.paper_id, b.batch_no, b.status;

-- ---------- 4. 参考数据 ------------------------------------------------------
INSERT INTO `role` (`role_code`, `role_name`, `description`) VALUES
  ('INSTITUTE_ADMIN', '研究所管理员', '维护本所人员与账号；受理批次并作出通过/退回；审批材料访问申请'),
  ('PAPER_OWNER', '论文负责人', '维护本人负责的论文、作者名单与材料；发起确认、提交审核'),
  ('CO_AUTHOR', '共同作者', '查看本人所属批次；以本人身份确认、撤回确认或提出异议'),
  ('MAINTAINER', '授权维护成员', '在负责人授予的范围内维护草稿、上传材料或登记实验'),
  ('DATA_USER', '数据使用者', '查看公开或已授权材料，申请受限材料并按授权范围下载');
