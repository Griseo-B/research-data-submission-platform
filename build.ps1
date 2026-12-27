# 一键重建交付物并跑一致性闸门。
# 用法：powershell -ExecutionPolicy Bypass -File .\build.ps1
#       powershell -ExecutionPolicy Bypass -File .\build.ps1 -SkipShots
param([switch]$SkipShots)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

python build/spec_model.py
python build/gen_ddl.py
python build/gen_er.py
python build/gen_er_chen.py
python build/gen_doc_1_task.py
python build/gen_doc_2_er.py
python build/gen_doc_3_logic.py
python build/gen_doc_4_ui.py
python build/gen_ppt.py
python build/gen_doc_7_report.py

if (-not $SkipShots) {
    powershell -NoProfile -ExecutionPolicy Bypass -File build/shots.ps1
    # 截图更新后重生成引用截图的界面说明与 PPT
    python build/gen_doc_4_ui.py
    python build/gen_ppt.py
}

python build/check_consistency.py
