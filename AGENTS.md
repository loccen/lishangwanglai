# 礼尚往来仓库说明

## 项目目标

- 当前仓库交付的是离线可安装的移动端 PWA，不再继续使用旧版静态页加本地 Python 服务。
- `礼金簿.json` 仅作为本地手动导入样本，不能进入 `public/`、源码常量或构建产物。
- 第一版只支持当前 `meta + pages[] + entries[]` 的导入导出格式，不扩展其他格式。

## 实现约束

- 首页只保留查询、待核实筛选和数据管理入口。
- 查询结果必须显示“第几页、第几条”。
- 关系、别名等附加信息统一写进备注，通过备注模糊查询命中。
- 数据管理里的编辑字段只包括姓名、金额、备注、待核实；新增记录允许选择插入页码。
- 修改必须写入本地 IndexedDB，刷新后仍保留。

## Agent Handoff Overrides

```yaml
truth_sources:
  - 礼金簿.json
  - 原始照片
  - README.md
required_checks:
  - npm run lint
  - npm run test
  - npm run build
evidence_rules:
  visual_changes:
    - browser screenshot required
  pwa_changes:
    - offline verification required
archive_policy:
  require_handoff_before_archive: true
  keep_large_artifacts_out_of_git: true
```
