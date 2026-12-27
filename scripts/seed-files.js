const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const storageRoot = process.env.SRHD_STORAGE_DIR || path.join(ROOT, 'storage');
const demoRoot = path.join(ROOT, 'demo-files');

const seedFiles = {
  'seed/paper1/paper-draft-v1.txt': [
    '面向多模态科研数据的可复现汇交方法研究',
    '（论文初稿 V1）',
    '',
    '摘要：本文研究科研论文原始数据汇交中的版本追踪、作者确认与审核追溯问题。',
    '关键词：科研数据汇交；版本管理；可复现性；数据库',
    '',
    '1 引言',
    '本稿用于数据库系统概论课程大作业的汇交演示。'
  ].join('\n'),
  'seed/paper1/code-v1.py': [
    '# 论文1 实验代码 V1',
    'SEED = 2026',
    'LEARNING_RATE = 0.001',
    '',
    'def train(epochs=50):',
    '    print(f"train with seed={SEED}, lr={LEARNING_RATE}, epochs={epochs}")',
    ''
  ].join('\n'),
  'seed/paper1/code-v2.py': [
    '# 论文1 实验代码 V2（未进入第一批次）',
    'SEED = 2026',
    'LEARNING_RATE = 0.0005',
    'BATCH_SIZE = 64',
    '',
    'def train(epochs=60):',
    '    print(f"train v2 with seed={SEED}, lr={LEARNING_RATE}, batch={BATCH_SIZE}, epochs={epochs}")',
    ''
  ].join('\n'),
  'seed/paper1/raw-data-v1.csv': [
    'sample_id,modality,label,split',
    'S001,text,0,train',
    'S002,image,1,train',
    'S003,text,1,test',
    ''
  ].join('\n'),
  'seed/paper1/raw-data-v2.csv': [
    'sample_id,modality,label,split,version_note',
    'S001,text,0,train,v2-cleaned',
    'S002,image,1,train,v2-cleaned',
    'S003,text,1,test,v2-cleaned',
    'S004,audio,1,test,v2-new',
    ''
  ].join('\n'),
  'seed/paper1/data-dict-v1.md': [
    '# 数据字典 V1',
    '',
    '| 字段 | 类型 | 说明 |',
    '| --- | --- | --- |',
    '| sample_id | VARCHAR | 样本编号 |',
    '| modality | VARCHAR | 模态 |',
    '| label | INT | 标签 |',
    '| split | VARCHAR | 划分 |'
  ].join('\n'),
  'seed/paper1/config-v1.yaml': [
    'seed: 2026',
    'learning_rate: 0.001',
    'epochs: 50',
    'batch_size: 32',
    'optimizer: Adam'
  ].join('\n'),
  'seed/paper1/log-v1.log': [
    '[2026-12-18 10:00:01] start training',
    '[2026-12-18 10:00:02] load raw-data-v1.csv',
    '[2026-12-18 10:02:15] epoch 50 finished',
    '[2026-12-18 10:02:16] run finished: SUCCESS',
    ''
  ].join('\n'),
  'seed/paper1/result-v1.csv': [
    'metric,value',
    'accuracy,0.912',
    'f1,0.903',
    'auc,0.955',
    ''
  ].join('\n'),
  'seed/paper1/readme-v1.txt': [
    '论文1 环境与说明 V1',
    '操作系统：Ubuntu 22.04',
    'Python：3.11.8',
    '关键软件版本（PyTorch、CUDA 等）：尚未填写，待补充。',
    ''
  ].join('\n'),
  'seed/paper2/paper-draft-v1.txt': [
    '对照项目：隐私增强的数据共享研究',
    '（论文初稿 V1）',
    '',
    '该论文属于项目成员可见范围，用于越权访问对照测试。'
  ].join('\n'),
  'seed/paper2/raw-data-v1.csv': [
    'record_id,sensitive_value',
    'P001,42',
    'P002,57',
    ''
  ].join('\n')
};

const demoFiles = {
  'README-env-v2.txt': [
    '论文1 环境与说明 V2',
    '操作系统：Ubuntu 22.04',
    'Python：3.11.8',
    'PyTorch：2.2.1',
    'CUDA：12.1',
    'GPU：NVIDIA GeForce RTX 4090',
    '说明：本文件补充第一批次缺失的关键软件版本；第一批次仍保留 V1 记录，不被覆盖。',
    ''
  ].join('\n')
};

function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }

function writeMap(root, map) {
  const out = [];
  for (const [rel, text] of Object.entries(map)) {
    const full = path.join(root, rel);
    ensureDir(path.dirname(full));
    fs.writeFileSync(full, text, 'utf8');
    const buf = Buffer.from(text, 'utf8');
    out.push({ storage_key: rel.replace(/\\/g, '/'), absolute_path: full, sha256: crypto.createHash('sha256').update(buf).digest('hex'), bytes: buf.length });
  }
  return out;
}

function writeSeedFiles() {
  const files = writeMap(storageRoot, seedFiles);
  writeMap(demoRoot, demoFiles);
  return files;
}

if (require.main === module) {
  const files = writeSeedFiles();
  console.log(JSON.stringify({ storageRoot, demoRoot, files }, null, 2));
}

module.exports = { ROOT, storageRoot, demoRoot, seedFiles, demoFiles, writeSeedFiles };
