# -*- coding: utf-8 -*-
"""由 spec_model.py 生成建表脚本：sql/01-schema.sql"""
import io
import sys

sys.path.insert(0, 'build')
import spec_model as M

DB = 'srhd'
CHARSET = 'utf8mb4'
COLLATE = 'utf8mb4_0900_ai_ci'


def col_line(c):
    parts = [f"  `{c['n']}` {c['t']}"]
    if c['gen']:
        parts.append(f"GENERATED ALWAYS AS ({c['gen']}) STORED")
    else:
        if c['nn'] or c['pk']:
            parts.append('NOT NULL')
        if c['ai']:
            parts.append('AUTO_INCREMENT')
        if c['d'] is not None:
            d = c['d']
            parts.append(f"DEFAULT {d}")
        if c['on_update']:
            parts.append('ON UPDATE CURRENT_TIMESTAMP')
    parts.append(f"COMMENT '{c['cn']}'")
    return ' '.join(parts)


def gen():
    out = []
    st = M.stats()
    out.append("""-- =============================================================================
-- 科研论文原始数据汇交管理平台  数据库建表脚本（逻辑结构 + 物理结构）
-- 目标数据库 : MySQL 8.0.16 及以上（依赖 CHECK 约束、生成列、窗口函数）
-- 字符集     : utf8mb4 / utf8mb4_0900_ai_ci
-- 执行顺序   : 1) 建库建表  2) 外键  3) 视图  4) 参考数据
-- 对象统计   : {t} 张表 / {c} 个字段 / {f} 个外键 / {k} 个 CHECK / {v} 个视图
-- 生成方式   : build/gen_ddl.py 读取 build/spec_model.py 自动生成，请勿手工修改
-- =============================================================================

-- ---------- 1. 建库 ----------------------------------------------------------
-- CREATE DATABASE IF NOT EXISTS {db} DEFAULT CHARACTER SET {cs} COLLATE {co};
-- USE {db};

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;
""".format(t=st['tables'], c=st['columns'], f=st['fks'], k=st['checks'], v=st['views'],
           db=DB, cs=CHARSET, co=COLLATE))

    for t in M.TABLES:
        body = [col_line(c) for c in t['cols']]
        pk = [c['n'] for c in t['cols'] if c['pk']]
        if pk:
            body.append(f"  PRIMARY KEY ({', '.join('`%s`' % x for x in pk)})")
        for uq in t.get('uq', []):
            nm = 'uk_' + t['name'] + '_' + '_'.join(uq)
            body.append(f"  UNIQUE KEY `{nm}` ({', '.join('`%s`' % x for x in uq)})")
        for ix in t.get('idx', []):
            nm = 'idx_' + t['name'] + '_' + '_'.join(ix)
            body.append(f"  KEY `{nm}` ({', '.join('`%s`' % x for x in ix)})")
        for ck in t.get('ck', []):
            if ck[0] == 'ck_enum':
                col, enum = ck[1], ck[2]
                vals = ', '.join("'%s'" % k for k, _ in M.ENUMS[enum])
                body.append(f"  CONSTRAINT `ck_{t['name']}_{col}` CHECK (`{col}` IN ({vals}))")
            else:
                body.append(f"  CONSTRAINT `{ck[0]}` CHECK ({ck[2]})")
        out.append(f"-- ---------- 表：{t['cn']}（{t['name']}）" + "-" * max(0, 46 - len(t['cn']) * 2))
        out.append("CREATE TABLE `%s` (\n%s\n) ENGINE=InnoDB DEFAULT CHARSET=%s COLLATE=%s COMMENT='%s';"
                   % (t['name'], ',\n'.join(body), CHARSET, COLLATE, t['cn'].replace("'", "''")))
        out.append('')

    out.append("-- ---------- 2. 外键约束 ------------------------------------------------------")
    out.append("-- 统一在建表后添加，避免循环引用；均使用 ON DELETE RESTRICT / ON UPDATE RESTRICT，")
    out.append("-- 历史数据不得级联删除，例外处已显式注明（CASCADE / SET NULL）。\n")
    for t in M.TABLES:
        for f in t.get('fk', []):
            nm = f"fk_{t['name']}_{f['col']}"
            out.append(f"ALTER TABLE `{t['name']}` ADD CONSTRAINT `{nm}` FOREIGN KEY (`{f['col']}`) "
                       f"REFERENCES `{f['ref_table']}` (`{f['ref_col']}`) "
                       f"ON DELETE {f['on_delete']} ON UPDATE RESTRICT;")
    for cf in M.COMPOSITE_FK:
        nm = 'fk_' + cf['table'] + '_batch_author'
        cols = ', '.join('`%s`' % c for c in cf['cols'])
        rcols = ', '.join('`%s`' % c for c in cf['ref_cols'])
        out.append(f"-- 复合外键：确认记录必须对应本批次名单中的作者（任务书第六节第 2 条）")
        out.append(f"ALTER TABLE `{cf['table']}` ADD CONSTRAINT `{nm}` FOREIGN KEY ({cols}) "
                   f"REFERENCES `{cf['ref_table']}` ({rcols}) ON DELETE {cf['on_delete']} ON UPDATE RESTRICT;")

    out.append("\nSET FOREIGN_KEY_CHECKS = 1;\n")
    out.append("-- ---------- 3. 视图 ----------------------------------------------------------")
    for v in M.VIEWS:
        out.append(f"-- {v['cn']}：{v['note']}")
        out.append("DROP VIEW IF EXISTS `%s`;\n%s;\n" % (v['name'], v['sql']))

    out.append("-- ---------- 4. 参考数据 ------------------------------------------------------")
    out.append("INSERT INTO `role` (`role_code`, `role_name`, `description`) VALUES")
    roles = [
        ('INSTITUTE_ADMIN', '研究所管理员', '维护本所人员与账号；受理批次并作出通过/退回；审批材料访问申请'),
        ('PAPER_OWNER', '论文负责人', '维护本人负责的论文、作者名单与材料；发起确认、提交审核'),
        ('CO_AUTHOR', '共同作者', '查看本人所属批次；以本人身份确认、撤回确认或提出异议'),
        ('MAINTAINER', '授权维护成员', '在负责人授予的范围内维护草稿、上传材料或登记实验'),
        ('DATA_USER', '数据使用者', '查看公开或已授权材料，申请受限材料并按授权范围下载'),
    ]
    out.append(',\n'.join("  ('%s', '%s', '%s')" % r for r in roles) + ";\n")
    return '\n'.join(out)


if __name__ == '__main__':
    sql = gen()
    io.open('sql/01-schema.sql', 'w', encoding='utf-8').write(sql)
    print('written sql/01-schema.sql', len(sql), 'chars')
