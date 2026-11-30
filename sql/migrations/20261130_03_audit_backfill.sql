-- =============================================================================
-- 迁移 03：把已有 author_confirmation 回填为 confirmation_history
-- 目的：升级前已存在的确认记录没有历史链，审计会出现“当前有确认、历史为空”。
-- 去重：按 (batch_id, person_id, action) 判断，重复执行不会重复插入。
-- 执行时机：可在 04-trigger.sql 之前或之后；history 没有 INSERT 触发器。
-- =============================================================================

SET NAMES utf8mb4;

INSERT INTO confirmation_history (batch_id, person_id, action, action_at, remark)
SELECT ac.batch_id,
       ac.person_id,
       CASE ac.status
         WHEN 'CONFIRMED' THEN 'CONFIRM'
         WHEN 'WITHDRAWN' THEN 'WITHDRAW'
         ELSE 'OBJECT'
       END,
       COALESCE(ac.last_action_at, ac.created_at),
       CONCAT('backfill status=', ac.status,
              CASE WHEN ac.remark IS NULL OR ac.remark = '' THEN ''
                   ELSE CONCAT('; ', ac.remark) END)
  FROM author_confirmation ac
 WHERE NOT EXISTS (
       SELECT 1
         FROM confirmation_history ch
        WHERE ch.batch_id = ac.batch_id
          AND ch.person_id = ac.person_id
          AND ch.action = CASE ac.status
                            WHEN 'CONFIRMED' THEN 'CONFIRM'
                            WHEN 'WITHDRAWN' THEN 'WITHDRAW'
                            ELSE 'OBJECT'
                          END);

-- 验收：每条 author_confirmation 至少有一条对应 action 的历史
-- SELECT COUNT(*) FROM author_confirmation ac
--  WHERE NOT EXISTS (SELECT 1 FROM confirmation_history ch
--                     WHERE ch.batch_id=ac.batch_id AND ch.person_id=ac.person_id);
