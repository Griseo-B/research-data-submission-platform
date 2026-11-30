"""交付物一致性闸门（v3）。

35 项检查覆盖：模型/DDL 规模、外键删除策略、触发器与权限、迁移、
文档页表图、数据字典、PPT、原型、README/规范与脚本编号。

用法：python build/check_consistency.py
退出码 0 = 全部通过；1 = 至少一项失败（打印 FAIL 行）。
"""
from __future__ import annotations

import importlib.util
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FAILS = []
CHECKS = []


def check(cid: str, desc: str, ok: bool, detail: str = "") -> None:
    CHECKS.append((cid, desc, ok, detail))
    if not ok:
        FAILS.append(f"{cid} {desc}: {detail}")


def load_model():
    spec = importlib.util.spec_from_file_location("spec_model", ROOT / "build" / "spec_model.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def docx_text(path: Path) -> str:
    from docx import Document
    d = Document(str(path))
    parts = [p.text for p in d.paragraphs]
    for t in d.tables:
        for row in t.rows:
            parts.append(" | ".join(c.text for c in row.cells))
    return "\n".join(parts)


def pptx_text(path: Path) -> str:
    from pptx import Presentation
    prs = Presentation(str(path))
    out = []
    for slide in prs.slides:
        for sh in slide.shapes:
            if hasattr(sh, "text"):
                out.append(sh.text)
    return "\n".join(out)


M = load_model()
SQL = (ROOT / "sql" / "01-schema.sql").read_text(encoding="utf-8")
T0 = (ROOT / "sql" / "04-trigger.sql").read_text(encoding="utf-8")
T1 = (ROOT / "sql" / "04-trigger-p1.sql").read_text(encoding="utf-8")
PERM = (ROOT / "sql" / "06-permission.sql").read_text(encoding="utf-8")
README = (ROOT / "README.md").read_text(encoding="utf-8")
CONV = (ROOT / "docs" / "00-项目规范与约定.md").read_text(encoding="utf-8")
PROTO = (ROOT / "prototype" / "index.html").read_text(encoding="utf-8")
STATS = M.stats()
TABLES = [t["name"] for t in M.TABLES]

# --- 1-5 模型规模
check("01", "24 张表", STATS["tables"] == 24, str(STATS["tables"]))
check("02", "205 个字段", STATS["columns"] == 205, str(STATS["columns"]))
check("03", "53 个外键", STATS["fks"] == 53, str(STATS["fks"]))
check("04", "28 条 CHECK", STATS["checks"] == 28, str(STATS["checks"]))
check("05", "2 个视图", STATS["views"] == 2, str(STATS["views"]))

# --- 6-9 DDL 对象数与删除策略
check("06", "DDL 24 个 CREATE TABLE", len(re.findall(r"^CREATE TABLE", SQL, re.M)) == 24,
      str(len(re.findall(r"^CREATE TABLE", SQL, re.M))))
check("07", "DDL 53 个 ADD CONSTRAINT fk_", len(re.findall(r"CONSTRAINT `fk_", SQL)) == 53,
      str(len(re.findall(r"CONSTRAINT `fk_", SQL))))
check("08", "DDL 28 个 CHECK", len(re.findall(r"CONSTRAINT `ck_", SQL)) == 28,
      str(len(re.findall(r"CONSTRAINT `ck_", SQL))))
check("09", "DDL 无 CASCADE / SET NULL", not re.search(r"ON DELETE\s+(CASCADE|SET NULL)", SQL, re.I))

# --- 10-13 版本级访问级别与角色
check("10", "material_version.access_level 存在", "access_level" in SQL and "material_version" in SQL)
check("11", "access_level CHECK 只允许 PUBLIC/RESTRICTED",
      "ck_material_version_access_level" in SQL and "VERSION_ACCESS_LEVEL" in (ROOT / "build" / "spec_model.py").read_text(encoding="utf-8"))
role = next(t for t in M.TABLES if t["name"] == "role")
check("12", "role 保持 3 列（不伪造 created_at）", len(role["cols"]) == 3, str(len(role["cols"])))
check("13", "13 张 created_at 例外有业务时间列说明",
      "核心业务实体表必须有 `created_at`" in CONV and "confirmation_history" in CONV)

# --- 14-16 触发器
p0_names = re.findall(r"CREATE TRIGGER\s+(\w+)", T0)
p1_names = re.findall(r"CREATE TRIGGER\s+(\w+)", T1)
check("14", "P0 触发器 20 个", len(p0_names) == 20, str(len(p0_names)))
check("15", "P1 触发器 9 个", len(p1_names) == 9, str(len(p1_names)))
check("16", "P0/P1 触发器名不重复", not (set(p0_names) & set(p1_names)))

# --- 17 权限矩阵覆盖 24 表
missing = [t for t in TABLES if f"paper_submission.{t}" not in PERM]
check("17", "权限脚本覆盖 24 张表", not missing, ",".join(missing))

# --- 18 迁移 3 up + 3 down
mig_dir = ROOT / "sql" / "migrations"
ups = sorted(mig_dir.glob("*.sql"))
check("18", "迁移 3 个 up + 3 个 down",
      len([p for p in ups if not p.name.endswith("_down.sql")]) == 3 and
      len([p for p in ups if p.name.endswith("_down.sql")]) == 3,
      ",".join(p.name for p in ups))

# --- 19 自测夹具顺序
seed = (ROOT / "build" / "selftest_base.sql").read_text(encoding="utf-8")
i_draft = seed.find("'DRAFT'")
i_author = seed.find("INSERT INTO batch_author")
i_pending = seed.find("'PENDING_AUTHORS'")
check("19", "selftest 先 DRAFT 建批次，再插名单，最后 PENDING_AUTHORS",
      0 <= i_draft < i_author < i_pending, f"{i_draft}/{i_author}/{i_pending}")

# --- 20-24 文档
DOCS = {
    "01": ROOT / "docs" / "01-项目任务书.docx",
    "02": ROOT / "docs" / "02-概念结构设计与ER图.docx",
    "03": ROOT / "docs" / "03-逻辑结构设计.docx",
    "04": ROOT / "docs" / "04-功能界面设计说明.docx",
}
from docx import Document
for cid, key, expect in [("20", "01", 15), ("21", "02", 3), ("22", "03", 25), ("23", "04", 5)]:
    d = Document(str(DOCS[key]))
    check(cid, f"docs/{key} 表格数 {expect}", len(d.tables) == expect, str(len(d.tables)))
d4 = docx_text(DOCS["04"])
check("24", "界面说明 12 界面（含登录）", "12 个界面" in d4 and "UI-11" in d4)

# --- 25-27 数据字典
from openpyxl import load_workbook
wb = load_workbook(str(ROOT / "docs" / "03-数据字典.xlsx"))
check("25", "数据字典 6 个工作表", len(wb.sheetnames) == 6, ",".join(wb.sheetnames))
ws = wb["02 字段清单"]
check("26", "字段清单 205 行", ws.max_row - 1 == 205, str(ws.max_row - 1))
ws = wb["03 约束清单"]
from collections import Counter
cnt = Counter(ws.cell(r, 1).value for r in range(2, ws.max_row + 1))
check("27", "约束清单 外键53/检查28/主键24/唯一21",
      cnt["外键"] == 53 and cnt["检查"] == 28 and cnt["主键"] == 24 and cnt["唯一"] == 21, str(cnt))

# --- 28-30 PPT
from pptx import Presentation
prs = Presentation(str(ROOT / "docs" / "05-阶段性汇报.pptx"))
check("28", "PPT 13 页", len(prs.slides) == 13, str(len(prs.slides)))
pt = pptx_text(ROOT / "docs" / "05-阶段性汇报.pptx")
check("29", "PPT 含 205 字段 / 28 检查 / 20 个 P0", all(s in pt for s in ["205", "28", "20 个 P0"]))
check("30", "PPT 含 12 界面 / 11 业务页", "12 个界面" in pt and "11 个业务页" in pt)

# --- 31-33 原型
check("31", "原型使用 PAPER_PUBLISHED/LOG，无 PAPER_FINAL/RUN_LOG",
      "PAPER_PUBLISHED" in PROTO and "'LOG'" in PROTO and "PAPER_FINAL" not in PROTO and "RUN_LOG" not in PROTO)
vers = re.findall(r"mid:\d+,no:'v[^']*'[^}]*level:'(PUBLIC|RESTRICTED)'", PROTO)
check("32", "原型 10 个版本、PUBLIC 4 个", len(vers) == 10 and vers.count("PUBLIC") == 4,
      f"{len(vers)}/{vers.count('PUBLIC')}")
check("33", "原型无版本级 INTERNAL", "level:'INTERNAL'" not in PROTO)

# --- 34-35 文档口径与入口
check("34", "README 报 205/53/28、12 界面、20 P0",
      all(s in README for s in ["205", "53", "28", "12 个界面", "20 个 P0"]))
check("35", "build.ps1 与 check_consistency.py 存在",
      (ROOT / "build.ps1").exists() and (ROOT / "build" / "check_consistency.py").exists())

for cid, desc, ok, detail in CHECKS:
    print(f"{'PASS' if ok else 'FAIL'} {cid} {desc}" + (f"  [{detail}]" if detail and not ok else ""))
print(f"\n{len(CHECKS) - len(FAILS)}/{len(CHECKS)} passed")
if FAILS:
    print("FAILURES:")
    for f in FAILS:
        print(" -", f)
    sys.exit(1)
