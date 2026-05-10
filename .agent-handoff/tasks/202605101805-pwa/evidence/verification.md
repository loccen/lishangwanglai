# 验证记录

## 已完成

- `python3` 读取本地 `礼金簿.json`：确认当前样本共有 14 页、552 条记录，`meta` 结构稳定。
- `npm run lint`：通过。
- `npm run test`：通过，当前共 8 个测试，覆盖导入导出、搜索逻辑、IndexedDB 数据层，以及 `App.test.tsx` 中的 UI 导入、查询、编辑、删除、导出交互。
- `npm run build`：通过，生成 `manifest.webmanifest`、`sw.js`、PWA 图标和静态资源。
- `find dist -type f | grep '礼金簿'`：无输出，确认构建产物未带入真实礼簿样本。
- Chrome 本地预览：看到了空库导入提示、数据管理入口、安装按钮。
- Chrome 桌面安装：点击安装按钮后，系统创建了独立的 `礼尚往来` Chrome App 进程。
- 停掉 `vite preview` 后刷新 Chrome：页面仍能显示已缓存内容，说明离线壳可用。
- Safari 本地预览：成功加载空库首页。
- 停掉 `vite preview` 后刷新 Safari：页面仍能显示空库首页，说明离线壳可用。
- iOS Simulator Safari：成功打开 `http://127.0.0.1:4173/`，空库首页按窄屏布局正常显示。
- Android 模拟器 Chrome：用 `adb reverse tcp:4173 tcp:4173` 后，通过 `http://127.0.0.1:4173/` 成功加载页面；关闭 `wifi` 和 `data` 后重新打开同一地址，`uiautomator dump` 仍能读到“礼尚往来”“导入礼簿”“当前离线”等关键文案，说明 Android 运行时里的离线壳可用。

## 弱证据

- Chrome 刷新后的离线页面里出现了已有 552 条记录和待核实筛选结果，说明该浏览器 profile 中已经存在本地礼簿数据并可离线查询；但这不是本次从空库手工走完文件选择器导入的强证据。
- iOS Simulator 的分享面板已能打开，但这轮还没在模拟器里顺利走完“添加到主屏幕”。

## 仍缺

- iPhone Safari 真机“添加到主屏幕 -> 独立启动 -> 断网刷新 -> 搜索”完整一轮。
- 安卓 Chrome 真机“安装应用 -> 独立启动 -> 断网刷新 -> 搜索”完整一轮。
- 从空库通过浏览器文件选择器手工导入 `礼金簿.json` 的强证据，以及随后导出再回导的端到端截图或录像。
