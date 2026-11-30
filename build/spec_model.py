# -*- coding: utf-8 -*-
"""
科研论文原始数据汇交管理平台 —— 权威逻辑模型（单一事实来源 Single Source of Truth）

本文件是全套交付物中"表结构"的唯一权威定义：
    build/gen_ddl.py        -> sql/01-schema.sql
    build/gen_er.py         -> figures/er/*.png
    build/gen_docx.py       -> docs/03-逻辑结构设计.docx, docs/03-数据字典.xlsx
    build/gen_pptx.py       -> docs/05-阶段性汇报.pptx（表数量等统计）
改动表结构时只改这里，再重新生成，避免文档与脚本不一致。

命名规范：
    表名    小写下划线单数        institute / paper_author
    主键    <表名>_id             paper_id
    外键    <被引用表名>_id        owner_person_id
    约束    pk_ / uk_ / fk_ / ck_ / idx_ + 表名 + 列名
    时间    创建 created_at，更新 updated_at，业务时间用 *_at，日期用 *_date
"""

# ---------------------------------------------------------------- 枚举字典
# 统一以 VARCHAR + CHECK 落地（不用 MySQL ENUM：便于迁移与扩展，取值集中在此处定义）
ENUMS = {
    "INSTITUTE_STATUS": [("ACTIVE", "正常"), ("CLOSED", "已撤销")],
    "PERSON_TYPE": [("INTERNAL", "内部人员"), ("EXTERNAL", "外部人员")],
    "PERSON_STATUS": [("ACTIVE", "在所"), ("LEFT", "已离所")],
    "ACCOUNT_STATUS": [("ENABLED", "启用"), ("DISABLED", "停用")],
    "PAPER_SUBMISSION_STATUS": [
        ("DRAFT", "未投稿"), ("SUBMITTED", "已投稿"), ("UNDER_REVIEW", "审稿中"),
        ("ACCEPTED", "已录用"), ("PUBLISHED", "已发表"), ("REJECTED", "被拒"),
    ],
    "PUBLIC_LEVEL": [
        ("PUBLIC", "公开"), ("INSTITUTE", "研究所内部"),
        ("PROJECT", "项目成员"), ("PRIVATE", "指定人员"),
    ],
    # 版本级公开级别：只决定“下载是否免 grant”，不替代论文级 PUBLIC_LEVEL
    "VERSION_ACCESS_LEVEL": [("PUBLIC", "公开"), ("RESTRICTED", "受限")],
    "AUTHOR_TYPE": [("INTERNAL", "内部作者"), ("EXTERNAL", "外部作者")],
    "MAINTAINER_SCOPE": [("MATERIAL", "仅材料"), ("EXPERIMENT", "仅实验"), ("ALL", "材料与实验")],
    "MATERIAL_TYPE": [
        ("PAPER_DRAFT", "论文初稿"), ("PAPER_SUBMITTED", "投稿稿"), ("PAPER_REVISED", "修改稿"),
        ("PAPER_ACCEPTED", "录用稿"), ("PAPER_PUBLISHED", "最终发表稿"), ("CODE", "代码"),
        ("RAW_DATA", "原始数据"), ("DATA_DICT", "数据字典"), ("CONFIG", "配置"),
        ("LOG", "运行日志"), ("RESULT", "实验结果文件"), ("FIGURE", "图表"), ("README", "说明文件"),
    ],
    "BATCH_STATUS": [
        ("DRAFT", "草稿"),
        ("PENDING_AUTHORS", "待共同作者确认"),
        ("AUTHORS_CONFIRMED", "确认完成待提交"),
        ("PENDING_REVIEW", "待管理员审核"),
        ("IN_REVIEW", "审核中"),
        ("OBJECTION", "存在异议"),
        ("REJECTED", "退回修改"),
        ("WITHDRAWN", "已撤回"),
        ("ARCHIVED", "已归档"),
    ],
    "CONFIRM_STATUS": [("CONFIRMED", "已确认"), ("WITHDRAWN", "已撤回"), ("OBJECTION", "有异议")],
    "CONFIRM_ACTION": [("CONFIRM", "确认"), ("WITHDRAW", "撤回确认"), ("OBJECT", "提出异议")],
    "SUBMISSION_STATUS": [
        ("SUBMITTED", "已提交待受理"), ("ACCEPTED", "已受理"), ("DECIDED", "已审核"),
    ],
    "REVIEW_DECISION": [("APPROVE", "通过"), ("REJECT", "退回")],
    "RUN_STATUS": [("RUNNING", "运行中"), ("SUCCESS", "成功"), ("FAILED", "失败")],
    "REQUEST_STATUS": [
        ("PENDING", "待审批"), ("APPROVED", "已通过"), ("REJECTED", "已拒绝"), ("CANCELLED", "已撤回"),
    ],
}

# 批次未结束状态（用于"同一论文同一时间只允许一个未结束批次"的生成列唯一约束）
OPEN_BATCH_STATUS = ["DRAFT", "PENDING_AUTHORS", "AUTHORS_CONFIRMED", "PENDING_REVIEW", "IN_REVIEW"]


def C(n, t, cn, nn=True, d=None, ai=False, pk=False, gen=None, on_update=False):
    """列定义：n=字段名 t=类型 cn=中文名 nn=非空 d=默认值 ai=自增 pk=主键 gen=生成列表达式"""
    return dict(n=n, t=t, cn=cn, nn=nn, d=d, ai=ai, pk=pk, gen=gen, on_update=on_update)


def E(col, enum):
    """CHECK 约束：col 取值必须属于枚举 enum"""
    return ("ck_enum", col, enum)


def FK(col, ref_table, ref_col="", on_delete="RESTRICT"):
    """外键：ref_col 省略时由 _resolve_fk() 取被引用表的单列主键（如 submission_batch 的主键是 batch_id 而非 submission_batch_id）"""
    return dict(col=col, ref_table=ref_table, ref_col=ref_col or None, on_delete=on_delete)


# ---------------------------------------------------------------- 表定义
TABLES = [
    # ============================================================ A 组织与权限
    dict(name="institute", cn="研究所", grp="A", note="基础版为单研究所部署，保留 institute 表以便提高要求的多研究所扩展；leader_person_id 可空以避免与 person 形成循环非空依赖。",
         cols=[
             C("institute_id", "BIGINT UNSIGNED", "研究所ID", ai=True, pk=True),
             C("code", "VARCHAR(32)", "研究所代码"),
             C("name", "VARCHAR(100)", "研究所名称"),
             C("intro", "VARCHAR(500)", "简介", nn=False),
             C("leader_person_id", "BIGINT UNSIGNED", "负责人（人员ID）", nn=False),
             C("status", "VARCHAR(20)", "状态", d="'ACTIVE'"),
             C("created_at", "DATETIME", "创建时间", d="CURRENT_TIMESTAMP"),
             C("updated_at", "DATETIME", "更新时间", d="CURRENT_TIMESTAMP", on_update=True),
         ],
         uq=[("code",), ("name",)], fk=[FK("leader_person_id", "person", on_delete="RESTRICT")],
         ck=[E("status", "INSTITUTE_STATUS")]),

    dict(name="person", cn="人员", grp="A", note="人员档案与登录账号分离：离职只改状态不删记录，历史作者关系得以保留；工号/学号在研究所内唯一。",
         cols=[
             C("person_id", "BIGINT UNSIGNED", "人员ID", ai=True, pk=True),
             C("institute_id", "BIGINT UNSIGNED", "所属研究所ID"),
             C("staff_no", "VARCHAR(32)", "工号/学号"),
             C("name", "VARCHAR(50)", "姓名"),
             C("person_type", "VARCHAR(20)", "人员类别", d="'INTERNAL'"),
             C("title", "VARCHAR(50)", "职称/年级", nn=False),
             C("email", "VARCHAR(120)", "联系邮箱", nn=False),
             C("phone", "VARCHAR(30)", "联系电话", nn=False),
             C("join_date", "DATE", "加入日期", nn=False),
             C("leave_date", "DATE", "离所日期", nn=False),
             C("status", "VARCHAR(20)", "在所状态", d="'ACTIVE'"),
             C("created_at", "DATETIME", "创建时间", d="CURRENT_TIMESTAMP"),
             C("updated_at", "DATETIME", "更新时间", d="CURRENT_TIMESTAMP", on_update=True),
         ],
         uq=[("institute_id", "staff_no")], fk=[FK("institute_id", "institute")],
         ck=[E("person_type", "PERSON_TYPE"), E("status", "PERSON_STATUS"),
             ("ck_leave_after_join", None, "leave_date IS NULL OR join_date IS NULL OR leave_date >= join_date")],
         idx=[("institute_id", "status")]),

    dict(name="account", cn="账号", grp="A", note="一个人员至多一个登录账号；停用账号不删除，保留审计主体。",
         cols=[
             C("account_id", "BIGINT UNSIGNED", "账号ID", ai=True, pk=True),
             C("person_id", "BIGINT UNSIGNED", "绑定人员ID"),
             C("login_name", "VARCHAR(64)", "登录名"),
             C("password_hash", "VARCHAR(255)", "口令散列（bcrypt）"),
             C("status", "VARCHAR(20)", "状态", d="'ENABLED'"),
             C("last_login_at", "DATETIME", "最近登录时间", nn=False),
             C("created_at", "DATETIME", "创建时间", d="CURRENT_TIMESTAMP"),
             C("updated_at", "DATETIME", "更新时间", d="CURRENT_TIMESTAMP", on_update=True),
         ],
         uq=[("person_id",), ("login_name",)], fk=[FK("person_id", "person")],
         ck=[E("status", "ACCOUNT_STATUS")]),

    dict(name="role", cn="角色", grp="A", note="角色是权限的基础维度，数据范围由关系表（本所/本批次作者/维护授权/访问授权）进一步限定，二者缺一不可。",
         cols=[
             C("role_code", "VARCHAR(32)", "角色代码", pk=True),
             C("role_name", "VARCHAR(50)", "角色名称"),
             C("description", "VARCHAR(200)", "职责说明", nn=False),
         ],
         uq=[], fk=[], ck=[]),

    dict(name="person_role", cn="人员角色", grp="A", note="角色分配与撤销均留痕（granted_at/revoked_at），用生成列 active_role 保证同一人员同一角色同时只有一条有效记录；撤销用写 revoked_at 而非删除。",
         cols=[
             C("person_role_id", "BIGINT UNSIGNED", "人员角色ID", ai=True, pk=True),
             C("person_id", "BIGINT UNSIGNED", "人员ID"),
             C("role_code", "VARCHAR(32)", "角色代码"),
             C("institute_id", "BIGINT UNSIGNED", "授权范围（研究所ID）", nn=False),
             C("granted_by_person_id", "BIGINT UNSIGNED", "授予人ID", nn=False),
             C("granted_at", "DATETIME", "授予时间", d="CURRENT_TIMESTAMP"),
             C("revoked_at", "DATETIME", "撤销时间", nn=False),
             C("revoke_reason", "VARCHAR(200)", "撤销原因", nn=False),
             C("active_role", "TINYINT", "有效标识（生成列）", nn=False,
               gen="IF(revoked_at IS NULL, 1, NULL)"),
         ],
         uq=[("person_id", "role_code", "active_role")], fk=[FK("person_id", "person"), FK("role_code", "role", "role_code"),
                                                            FK("institute_id", "institute", on_delete="RESTRICT"),
                                                            FK("granted_by_person_id", "person", on_delete="RESTRICT")],
         ck=[], idx=[("role_code",)]),

    # ============================================================ B 论文与材料
    dict(name="paper", cn="论文", grp="B", note="主管研究所与负责人固定；public_level 决定访问范围，归档不改变该级别；查询按负责人/作者/汇交状态过滤，故在 institute_id+owner_person_id 上建联合索引。",
         cols=[
             C("paper_id", "BIGINT UNSIGNED", "论文ID", ai=True, pk=True),
             C("institute_id", "BIGINT UNSIGNED", "主管研究所ID"),
             C("owner_person_id", "BIGINT UNSIGNED", "负责人（人员ID）"),
             C("title", "VARCHAR(300)", "论文标题"),
             C("abstract", "TEXT", "摘要", nn=False),
             C("keywords", "VARCHAR(300)", "关键词", nn=False),
             C("research_field", "VARCHAR(100)", "研究方向", nn=False),
             C("venue", "VARCHAR(200)", "投稿期刊/会议", nn=False),
             C("submission_status", "VARCHAR(30)", "投稿状态", d="'DRAFT'"),
             C("doi", "VARCHAR(100)", "DOI", nn=False),
             C("public_level", "VARCHAR(20)", "公开级别", d="'INSTITUTE'"),
             C("created_at", "DATETIME", "创建时间", d="CURRENT_TIMESTAMP"),
             C("updated_at", "DATETIME", "更新时间", d="CURRENT_TIMESTAMP", on_update=True),
         ],
         uq=[("doi",)], fk=[FK("institute_id", "institute"), FK("owner_person_id", "person")],
         ck=[E("submission_status", "PAPER_SUBMISSION_STATUS"), E("public_level", "PUBLIC_LEVEL")],
         idx=[("institute_id", "owner_person_id")]),

    dict(name="paper_author", cn="论文作者", grp="B", note="人员与论文的多对多关系，承载作者顺序与通讯作者标识；uk(paper_id,person_id) 保证作者不重复，uk(paper_id,author_order) 保证顺序不重复，两条要求全部由数据库约束落地。",
         cols=[
             C("paper_author_id", "BIGINT UNSIGNED", "论文作者ID", ai=True, pk=True),
             C("paper_id", "BIGINT UNSIGNED", "论文ID"),
             C("person_id", "BIGINT UNSIGNED", "人员ID"),
             C("author_order", "INT", "作者顺序"),
             C("is_corresponding", "TINYINT(1)", "是否通讯作者", d="0"),
             C("affiliation", "VARCHAR(200)", "单位", nn=False),
             C("author_type", "VARCHAR(20)", "作者类型", d="'INTERNAL'"),
             C("created_at", "DATETIME", "创建时间", d="CURRENT_TIMESTAMP"),
         ],
         uq=[("paper_id", "person_id"), ("paper_id", "author_order")],
         fk=[FK("paper_id", "paper", on_delete="RESTRICT"), FK("person_id", "person")],
         ck=[E("author_type", "AUTHOR_TYPE"), ("ck_order_positive", None, "author_order >= 1")],
         idx=[("person_id",)]),

    dict(name="paper_maintainer", cn="维护成员授权", grp="B", note="负责人授予的维护范围单独成表：维护权不等于作者身份，也不等于确认权；撤销写 revoked_at 保留历史。",
         cols=[
             C("paper_maintainer_id", "BIGINT UNSIGNED", "授权ID", ai=True, pk=True),
             C("paper_id", "BIGINT UNSIGNED", "论文ID"),
             C("person_id", "BIGINT UNSIGNED", "被授权人员ID"),
             C("scope", "VARCHAR(20)", "授权范围", d="'ALL'"),
             C("granted_by_person_id", "BIGINT UNSIGNED", "授予人（负责人）ID"),
             C("granted_at", "DATETIME", "授予时间", d="CURRENT_TIMESTAMP"),
             C("revoked_at", "DATETIME", "撤销时间", nn=False),
         ],
         uq=[("paper_id", "person_id")],
         fk=[FK("paper_id", "paper", on_delete="RESTRICT"), FK("person_id", "person"),
             FK("granted_by_person_id", "person")],
         ck=[E("scope", "MAINTAINER_SCOPE")], idx=[("person_id",)]),

    dict(name="material", cn="科研材料", grp="B", note="区分逻辑材料与具体版本：material 是稳定的逻辑对象，版本信息全部落在 material_version，避免“更新即覆盖”。",
         cols=[
             C("material_id", "BIGINT UNSIGNED", "材料ID", ai=True, pk=True),
             C("paper_id", "BIGINT UNSIGNED", "所属论文ID"),
             C("material_type", "VARCHAR(30)", "材料类型"),
             C("name", "VARCHAR(200)", "材料名称"),
             C("description", "VARCHAR(500)", "说明", nn=False),
             C("created_by_person_id", "BIGINT UNSIGNED", "创建人ID"),
             C("created_at", "DATETIME", "创建时间", d="CURRENT_TIMESTAMP"),
             C("updated_at", "DATETIME", "更新时间", d="CURRENT_TIMESTAMP", on_update=True),
         ],
         uq=[("paper_id", "name")],
         fk=[FK("paper_id", "paper", on_delete="RESTRICT"), FK("created_by_person_id", "person")],
         ck=[E("material_type", "MATERIAL_TYPE")], idx=[("material_type",)]),

    dict(name="material_version", cn="材料版本", grp="B", note="版本号在同一材料内递增且唯一；存储标识全局唯一指向文件系统对象；保存 SHA-256 供完整性校验，禁止原地覆盖（由应用层 + 仅 INSERT 权限保证；P1 可选触发器兜底）。access_level 只决定下载是否免 grant，仍受论文 public_level 发现上限约束。",
         cols=[
             C("version_id", "BIGINT UNSIGNED", "版本ID", ai=True, pk=True),
             C("material_id", "BIGINT UNSIGNED", "材料ID"),
             C("version_no", "INT", "版本号"),
             C("file_name", "VARCHAR(255)", "文件名"),
             C("file_format", "VARCHAR(20)", "格式"),
             C("file_size", "BIGINT UNSIGNED", "大小（字节）", nn=False),
             C("storage_key", "VARCHAR(300)", "存储标识"),
             C("sha256", "CHAR(64)", "SHA-256 摘要"),
             C("uploader_person_id", "BIGINT UNSIGNED", "上传人ID"),
             C("uploaded_at", "DATETIME", "上传时间", d="CURRENT_TIMESTAMP"),
             C("change_note", "VARCHAR(500)", "修改说明", nn=False),
             C("access_level", "VARCHAR(20)", "版本访问级别", d="'RESTRICTED'"),
         ],
         uq=[("material_id", "version_no"), ("storage_key",)],
         fk=[FK("material_id", "material", on_delete="RESTRICT"), FK("uploader_person_id", "person")],
         ck=[("ck_version_positive", None, "version_no >= 1"),
             E("access_level", "VERSION_ACCESS_LEVEL")],
         idx=[("sha256",), ("material_id", "access_level")]),

    # ============================================================ C 汇交批次与确认
    dict(name="submission_batch", cn="汇交批次", grp="C", note="一次送审一个批次；生成列 active_paper_id 配合唯一索引，实现“同一论文同一时间只允许一个未结束批次”，无需应用层加锁。",
         cols=[
             C("batch_id", "BIGINT UNSIGNED", "批次ID", ai=True, pk=True),
             C("paper_id", "BIGINT UNSIGNED", "论文ID"),
             C("batch_no", "INT", "批次序号（第几轮）"),
             C("initiator_person_id", "BIGINT UNSIGNED", "发起人ID"),
             C("status", "VARCHAR(30)", "批次状态", d="'DRAFT'"),
             C("opened_at", "DATETIME", "进入确认时间", nn=False),
             C("submitted_at", "DATETIME", "提交审核时间", nn=False),
             C("closed_at", "DATETIME", "结束时间", nn=False),
             C("close_reason", "VARCHAR(200)", "结束原因", nn=False),
             C("created_at", "DATETIME", "创建时间", d="CURRENT_TIMESTAMP"),
             C("updated_at", "DATETIME", "更新时间", d="CURRENT_TIMESTAMP", on_update=True),
             C("active_paper_id", "BIGINT UNSIGNED", "未结束标识（生成列）", nn=False,
               gen="CASE WHEN status IN ('DRAFT','PENDING_AUTHORS','AUTHORS_CONFIRMED','PENDING_REVIEW','IN_REVIEW') THEN paper_id END"),
         ],
         uq=[("paper_id", "batch_no"), ("active_paper_id",)],
         fk=[FK("paper_id", "paper"), FK("initiator_person_id", "person")],
         ck=[E("status", "BATCH_STATUS"), ("ck_batch_no", None, "batch_no >= 1")],
         idx=[("status",)]),

    dict(name="batch_paper_snapshot", cn="批次论文快照", grp="C", note="发起确认时冻结论文信息与公开范围（1:1 于批次）。之后论文被修改也不影响本批次，回查历史批次时直接读本表而非 paper。",
         cols=[
             C("batch_id", "BIGINT UNSIGNED", "批次ID", pk=True),
             C("title", "VARCHAR(300)", "论文标题（快照）"),
             C("abstract", "TEXT", "摘要（快照）", nn=False),
             C("keywords", "VARCHAR(300)", "关键词（快照）", nn=False),
             C("venue", "VARCHAR(200)", "期刊/会议（快照）", nn=False),
             C("doi", "VARCHAR(100)", "DOI（快照）", nn=False),
             C("public_level", "VARCHAR(20)", "公开级别（快照）"),
             C("paper_version_id", "BIGINT UNSIGNED", "论文版本ID（材料版本）"),
             C("frozen_at", "DATETIME", "冻结时间", d="CURRENT_TIMESTAMP"),
         ],
         uq=[], fk=[FK("batch_id", "submission_batch", on_delete="RESTRICT"),
                    FK("paper_version_id", "material_version")],
         ck=[E("public_level", "PUBLIC_LEVEL")]),

    dict(name="batch_author", cn="批次作者名单", grp="C", note="本批次作者名单与顺序快照，主键 (batch_id,person_id)；它是确认记录的父表，构成“确认只能由本批次名单内作者发起”的复合外键基础。",
         cols=[
             C("batch_id", "BIGINT UNSIGNED", "批次ID", pk=True),
             C("person_id", "BIGINT UNSIGNED", "人员ID", pk=True),
             C("author_order", "INT", "作者顺序（快照）"),
             C("is_corresponding", "TINYINT(1)", "是否通讯作者", d="0"),
             C("author_type", "VARCHAR(20)", "作者类型"),
             C("affiliation", "VARCHAR(200)", "单位", nn=False),
         ],
         uq=[("batch_id", "author_order")],
         fk=[FK("batch_id", "submission_batch", on_delete="RESTRICT"), FK("person_id", "person")],
         ck=[E("author_type", "AUTHOR_TYPE"), ("ck_ba_order", None, "author_order >= 1")],
         idx=[("person_id",)]),

    dict(name="batch_material", cn="批次材料清单", grp="C", note="冻结本轮送审涉及的材料版本范围（指向具体 version_id 而非“最新版本”），并冗余 material_type/version_no 便于展示与校验。",
         cols=[
             C("batch_material_id", "BIGINT UNSIGNED", "清单ID", ai=True, pk=True),
             C("batch_id", "BIGINT UNSIGNED", "批次ID"),
             C("material_id", "BIGINT UNSIGNED", "材料ID"),
             C("version_id", "BIGINT UNSIGNED", "材料版本ID"),
             C("material_type", "VARCHAR(30)", "材料类型（冗余）"),
             C("version_no", "INT", "版本号（冗余）"),
         ],
         uq=[("batch_id", "version_id")],
         fk=[FK("batch_id", "submission_batch", on_delete="RESTRICT"),
             FK("material_id", "material"), FK("version_id", "material_version")],
         ck=[E("material_type", "MATERIAL_TYPE")], idx=[("material_id",)]),

    dict(name="batch_experiment", cn="批次实验快照", grp="C", note="冻结本轮关联的实验运行及其参数、软硬件环境，保证“重现当时内容”；运行记录本身仍在 experiment_run 中只增不改。",
         cols=[
             C("batch_experiment_id", "BIGINT UNSIGNED", "快照ID", ai=True, pk=True),
             C("batch_id", "BIGINT UNSIGNED", "批次ID"),
             C("run_id", "BIGINT UNSIGNED", "实验运行ID"),
             C("params_snapshot", "TEXT", "参数快照"),
             C("hw_env_snapshot", "VARCHAR(300)", "硬件环境快照", nn=False),
             C("sw_env_snapshot", "VARCHAR(300)", "软件环境快照", nn=False),
         ],
         uq=[("batch_id", "run_id")],
         fk=[FK("batch_id", "submission_batch", on_delete="RESTRICT"), FK("run_id", "experiment_run")],
         ck=[], idx=[("run_id",)]),

    dict(name="author_confirmation", cn="作者确认（当前有效）", grp="C", note="每批次每作者仅一行，只保存“当前有效状态”，天然满足“同一批次同一作者只有一个当前有效确认”；复合外键指向 batch_author，确保确认人不属于本批次名单时无法插入。",
         cols=[
             C("batch_id", "BIGINT UNSIGNED", "批次ID", pk=True),
             C("person_id", "BIGINT UNSIGNED", "人员ID", pk=True),
             C("status", "VARCHAR(20)", "当前状态", d="'CONFIRMED'"),
             C("last_action_at", "DATETIME", "最近操作时间", d="CURRENT_TIMESTAMP"),
             C("remark", "VARCHAR(500)", "意见/异议理由", nn=False),
             C("created_at", "DATETIME", "首次确认时间", d="CURRENT_TIMESTAMP"),
         ],
         uq=[], fk=[],  # 复合外键单独在 gen_ddl 中按 (batch_id, person_id) 生成
         ck=[E("status", "CONFIRM_STATUS")], idx=[("status",)]),

    dict(name="confirmation_history", cn="确认操作历史", grp="C", note="追加型日志：确认、撤回、异议的每一次动作都留痕，不更新不删除，用于追溯与审计。",
         cols=[
             C("history_id", "BIGINT UNSIGNED", "历史ID", ai=True, pk=True),
             C("batch_id", "BIGINT UNSIGNED", "批次ID"),
             C("person_id", "BIGINT UNSIGNED", "人员ID"),
             C("action", "VARCHAR(20)", "操作类型"),
             C("action_at", "DATETIME", "操作时间", d="CURRENT_TIMESTAMP"),
             C("remark", "VARCHAR(500)", "备注/理由", nn=False),
         ],
         uq=[], fk=[], ck=[E("action", "CONFIRM_ACTION")], idx=[("batch_id", "person_id")]),

    dict(name="submission", cn="送审单（含审核结论）", grp="D", note="送审与审核结论 1:1 合表：uk(batch_id) 保证同一批次不会产生两条送审/审核任务，重复提交在数据库层即被拒绝；decision 为空表示尚未受理或审核。",
         cols=[
             C("submission_id", "BIGINT UNSIGNED", "送审单ID", ai=True, pk=True),
             C("batch_id", "BIGINT UNSIGNED", "批次ID"),
             C("submitter_person_id", "BIGINT UNSIGNED", "提交人ID"),
             C("submitted_at", "DATETIME", "提交时间", d="CURRENT_TIMESTAMP"),
             C("status", "VARCHAR(20)", "送审状态", d="'SUBMITTED'"),
             C("accepted_by_person_id", "BIGINT UNSIGNED", "受理管理员ID", nn=False),
             C("accepted_at", "DATETIME", "受理时间", nn=False),
             C("reviewer_person_id", "BIGINT UNSIGNED", "审核管理员ID", nn=False),
             C("decision", "VARCHAR(20)", "审核结论", nn=False),
             C("comment", "VARCHAR(500)", "审核意见", nn=False),
             C("decided_at", "DATETIME", "审核时间", nn=False),
         ],
         uq=[("batch_id",)],
         fk=[FK("batch_id", "submission_batch"), FK("submitter_person_id", "person"),
             FK("accepted_by_person_id", "person", on_delete="RESTRICT"),
             FK("reviewer_person_id", "person", on_delete="RESTRICT")],
         ck=[E("status", "SUBMISSION_STATUS"), E("decision", "REVIEW_DECISION"),
             ("ck_reject_comment", None, "decision IS NULL OR decision = 'APPROVE' OR comment IS NOT NULL")],
         idx=[("status",)]),

    # ============================================================ E 实验追溯
    dict(name="experiment", cn="实验任务", grp="E", note="登记实验目标、方案与评价指标；平台只做登记与追溯，不承担调度执行。",
         cols=[
             C("experiment_id", "BIGINT UNSIGNED", "实验任务ID", ai=True, pk=True),
             C("paper_id", "BIGINT UNSIGNED", "所属论文ID"),
             C("title", "VARCHAR(200)", "实验名称"),
             C("purpose", "TEXT", "实验目的", nn=False),
             C("plan", "TEXT", "实验方案", nn=False),
             C("metrics", "VARCHAR(500)", "评价指标", nn=False),
             C("created_by_person_id", "BIGINT UNSIGNED", "登记人ID"),
             C("created_at", "DATETIME", "创建时间", d="CURRENT_TIMESTAMP"),
             C("updated_at", "DATETIME", "更新时间", d="CURRENT_TIMESTAMP", on_update=True),
         ],
         uq=[], fk=[FK("paper_id", "paper", on_delete="RESTRICT"), FK("created_by_person_id", "person")],
         ck=[]),

    dict(name="experiment_run", cn="实验运行", grp="E", note="每次运行记录实际使用的代码/数据/日志版本（外键指向具体 material_version），追溯时不取最新版本；类型是否正确由触发器校验。",
         cols=[
             C("run_id", "BIGINT UNSIGNED", "运行ID", ai=True, pk=True),
             C("experiment_id", "BIGINT UNSIGNED", "实验任务ID"),
             C("code_version_id", "BIGINT UNSIGNED", "代码版本ID", nn=False),
             C("data_version_id", "BIGINT UNSIGNED", "数据版本ID", nn=False),
             C("log_version_id", "BIGINT UNSIGNED", "日志版本ID", nn=False),
             C("param_text", "TEXT", "运行参数", nn=False),
             C("hw_env", "VARCHAR(300)", "硬件环境", nn=False),
             C("sw_env", "VARCHAR(300)", "软件环境（含关键软件版本）", nn=False),
             C("started_at", "DATETIME", "开始时间"),
             C("ended_at", "DATETIME", "结束时间", nn=False),
             C("run_status", "VARCHAR(20)", "运行状态", d="'RUNNING'"),
             C("operator_person_id", "BIGINT UNSIGNED", "操作人ID"),
         ],
         uq=[], fk=[FK("experiment_id", "experiment", on_delete="RESTRICT"),
                    FK("code_version_id", "material_version"), FK("data_version_id", "material_version"),
                    FK("log_version_id", "material_version"), FK("operator_person_id", "person")],
         ck=[E("run_status", "RUN_STATUS"),
             ("ck_run_time", None, "ended_at IS NULL OR ended_at >= started_at")],
         idx=[("code_version_id",), ("data_version_id",)]),

    dict(name="experiment_result", cn="实验结果", grp="E", note="结果文件（材料版本）关联到具体运行，并可登记论文中的图表编号与结论，构成“结果→运行→代码/数据版本”的反向追溯链。",
         cols=[
             C("result_id", "BIGINT UNSIGNED", "结果ID", ai=True, pk=True),
             C("run_id", "BIGINT UNSIGNED", "运行ID"),
             C("result_version_id", "BIGINT UNSIGNED", "结果文件版本ID"),
             C("metric_summary", "VARCHAR(300)", "指标摘要", nn=False),
             C("figure_no", "VARCHAR(50)", "论文图表编号", nn=False),
             C("conclusion", "VARCHAR(500)", "结论说明", nn=False),
         ],
         uq=[("run_id", "result_version_id")],
         fk=[FK("run_id", "experiment_run", on_delete="RESTRICT"), FK("result_version_id", "material_version")],
         ck=[], idx=[("result_version_id",)]),

    # ============================================================ F 共享与审计
    dict(name="access_request", cn="访问申请", grp="F", note="申请状态与真实授权分离：本表只记录申请与审批结论，真正的可下载权限由 access_grant 承载，避免“申请通过”被误当成“已授权”。",
         cols=[
             C("request_id", "BIGINT UNSIGNED", "申请ID", ai=True, pk=True),
             C("applicant_person_id", "BIGINT UNSIGNED", "申请人ID"),
             C("version_id", "BIGINT UNSIGNED", "申请的材料版本ID"),
             C("reason", "VARCHAR(500)", "申请理由"),
             C("status", "VARCHAR(20)", "申请状态", d="'PENDING'"),
             C("created_at", "DATETIME", "申请时间", d="CURRENT_TIMESTAMP"),
             C("decided_by_person_id", "BIGINT UNSIGNED", "审批人ID", nn=False),
             C("decided_at", "DATETIME", "审批时间", nn=False),
             C("decision_note", "VARCHAR(500)", "审批意见", nn=False),
         ],
         uq=[], fk=[FK("applicant_person_id", "person"), FK("version_id", "material_version"),
                    FK("decided_by_person_id", "person", on_delete="RESTRICT")],
         ck=[E("status", "REQUEST_STATUS")], idx=[("status",), ("version_id",)]),

    dict(name="access_grant", cn="访问授权", grp="F", note="授权精确到材料版本：新增版本不会自动继承；valid_to 与 revoked_at 支持有效期与撤销（提高要求）；下载次数用于统计。",
         cols=[
             C("grant_id", "BIGINT UNSIGNED", "授权ID", ai=True, pk=True),
             C("request_id", "BIGINT UNSIGNED", "访问申请ID"),
             C("version_id", "BIGINT UNSIGNED", "材料版本ID"),
             C("granted_person_id", "BIGINT UNSIGNED", "被授权人员ID"),
             C("approved_by_person_id", "BIGINT UNSIGNED", "审批人ID"),
             C("approved_at", "DATETIME", "审批时间", d="CURRENT_TIMESTAMP"),
             C("valid_from", "DATETIME", "生效时间", d="CURRENT_TIMESTAMP"),
             C("valid_to", "DATETIME", "失效时间", nn=False),
             C("revoked_at", "DATETIME", "撤销时间", nn=False),
             C("download_count", "INT", "下载次数", d="0"),
         ],
         uq=[("request_id",)], fk=[FK("request_id", "access_request"),
                                    FK("version_id", "material_version"), FK("granted_person_id", "person"),
                                    FK("approved_by_person_id", "person")],
         ck=[("ck_grant_valid", None, "valid_to IS NULL OR valid_to >= valid_from")],
         idx=[("version_id",), ("granted_person_id",)]),

    dict(name="operation_log", cn="操作日志", grp="F", note="关键变更的审计留痕，由触发器自动写入；detail 用 JSON 保存变更摘要，便于比对前后值。",
         cols=[
             C("log_id", "BIGINT UNSIGNED", "日志ID", ai=True, pk=True),
             C("operator_account_id", "BIGINT UNSIGNED", "操作账号ID", nn=False),
             C("operator_person_id", "BIGINT UNSIGNED", "操作人员ID", nn=False),
             C("target_type", "VARCHAR(50)", "对象类型"),
             C("target_id", "BIGINT UNSIGNED", "对象ID", nn=False),
             C("action", "VARCHAR(50)", "操作类型"),
             C("detail", "JSON", "变更摘要", nn=False),
             C("created_at", "DATETIME", "发生时间", d="CURRENT_TIMESTAMP"),
         ],
         uq=[], fk=[FK("operator_account_id", "account", on_delete="RESTRICT"),
                    FK("operator_person_id", "person", on_delete="RESTRICT")],
         ck=[], idx=[("target_type", "target_id"), ("created_at",)]),
]

# 复合外键（普通 fk 列表无法表达）：(src_cols) -> (ref_table, ref_cols)
COMPOSITE_FK = [
    # 确认记录必须对应本批次名单中的作者（任务书第六节第 2 条）
    dict(table="author_confirmation", cols=["batch_id", "person_id"], ref_table="batch_author",
         ref_cols=["batch_id", "person_id"], on_delete="RESTRICT"),
    dict(table="confirmation_history", cols=["batch_id", "person_id"], ref_table="batch_author",
         ref_cols=["batch_id", "person_id"], on_delete="RESTRICT"),
]

# ---------------------------------------------------------------- 外键解析
def _resolve_fk():
    """未显式给出 ref_col 的外键，按其被引用表的单列主键解析。"""
    pk = {t["name"]: [c["n"] for c in t["cols"] if c["pk"]] for t in TABLES}
    for t in TABLES:
        for f in t["fk"]:
            if not f["ref_col"]:
                cols = pk[f["ref_table"]]
                assert len(cols) == 1, f"{t['name']}.{f['col']} 引用的表有复合主键，必须显式给出 ref_col"
                f["ref_col"] = cols[0]


_resolve_fk()

# ---------------------------------------------------------------- 视图
VIEWS = [
    dict(name="v_submission_overview", cn="汇交总览视图",
         note="任务书要求的“汇交总览视图”：一行一篇论文，展示当前批次、确认人数、作者总数、审核状态与最近更新时间。",
         sql="""CREATE OR REPLACE VIEW v_submission_overview AS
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
  LEFT JOIN submission s ON s.batch_id = b.batch_id"""),
    dict(name="v_batch_confirmation_progress", cn="批次确认进度视图",
         note="支撑“作者确认明细”“研究所未完成确认论文”两类查询与进度看板（已确认/总数/未确认/异议名单）。",
         sql="""CREATE OR REPLACE VIEW v_batch_confirmation_progress AS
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
 GROUP BY b.batch_id, b.paper_id, b.batch_no, b.status"""),
]

# ---------------------------------------------------------------- 统计
def stats():
    n_tab = len(TABLES)
    n_col = sum(len(t["cols"]) for t in TABLES)
    n_fk = sum(len(t["fk"]) for t in TABLES) + len(COMPOSITE_FK)
    n_ck = sum(len([c for c in t["ck"] if c[0]]) for t in TABLES)
    return dict(tables=n_tab, columns=n_col, fks=n_fk, checks=n_ck, views=len(VIEWS))


if __name__ == "__main__":
    print(stats())
