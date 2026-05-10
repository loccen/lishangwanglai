# 礼尚往来 PWA 第一版实施 Handoff

## 已验证基线

- 当前仓库已初始化 Git，主分支为 `main`
- `.agent-handoff` 基础文件已生成
- 旧版 `review_server.py` 已移除，根目录正在切换到 Vite 工程结构

## 未完成

- 写完正式 `package.json`、PWA 配置和 React 源码
- 安装依赖并做骨架初始化提交
- 完成本地数据、搜索、管理、导出、测试和浏览器验收

## 第一步该做什么

- 先检查 `package.json`、`vite.config.ts`、`src/` 的当前内容，再写入正式 PWA 骨架和仓库 README

## 先看哪些文件/命令

- `AGENTS.md`
- `.agent-handoff/ACTIVE.md`
- `.agent-handoff/tasks/202605101805-pwa/task.md`
- `package.json`
- `礼金簿.json`

## 风险

- 依赖安装需要网络权限
- 如果把真实礼簿数据放进 `public/` 或源码常量，会直接违背本仓库约束
