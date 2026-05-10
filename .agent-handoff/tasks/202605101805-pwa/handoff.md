# 礼尚往来 PWA 第一版实施 Handoff

## 已验证基线

- 提交 `6ca8489` 已包含当前 PWA 实现
- 提交 `1b7d3d5` 已补充初版 handoff 记录
- `npm run lint`、`npm run test`、`npm run build` 已通过
- Chrome 与 Safari 桌面浏览器都能在停掉预览服务后继续显示缓存页面
- Chrome 桌面安装已拉起独立 `礼尚往来` App
- iOS Simulator Safari 与 Android 模拟器 Chrome 都已成功打开应用页；Android 模拟器离线后仍能加载缓存壳
- `dist/` 未带入 `礼金簿.json`

## 未完成

- iPhone Safari 真机安装、独立启动、离线刷新、搜索 smoke
- 安卓 Chrome 真机安装、独立启动、离线刷新、搜索 smoke
- 空库通过文件选择器手工导入 `礼金簿.json` 的强证据

## 第一步该做什么

- 先看 `evidence/verification.md`，然后在真机上按“安装 -> 启动 -> 导入 -> 搜索 -> 断网刷新 -> 导出”顺序补 smoke

## 先看哪些文件/命令

- `AGENTS.md`
- `.agent-handoff/ACTIVE.md`
- `.agent-handoff/tasks/202605101805-pwa/task.md`
- `.agent-handoff/tasks/202605101805-pwa/evidence/verification.md`
- `README.md`

## 风险

- 真机安装 smoke 还没做完，不能把“桌面浏览器通过”或“模拟器通过”当成最终移动端验收
- 后续任何提交都不能把 `礼金簿.json`、`礼金簿.backup.json` 或 `原始照片/` 带进 Git
