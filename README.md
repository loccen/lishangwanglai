# 礼尚往来

礼尚往来是一个本地优先的礼簿 PWA。它默认空库运行，首次安装后由你手动导入仓库根目录的 `礼金簿.json`，后续查询、按字母浏览名单、补备注、核实、删除和导出都只发生在当前设备的本地存储里。

## 当前范围

- 前端技术栈：`Vite + React + TypeScript + vite-plugin-pwa`
- 本地存储：`IndexedDB`
- 导入导出格式：仅支持当前 `meta + pages[] + entries[]`
- 目标设备：iPhone Safari 和安卓 Chrome
- 页面结构：`查询 / 名单 / 管理` 三个 tab，首页默认只保留查询

## 开发命令

```bash
npm install
npm run dev
```

需要局域网手机访问时：

```bash
npm run dev -- --host 0.0.0.0
```

## 检查命令

```bash
npm run lint
npm run test
npm run build
```

## GitHub Pages

- 推送到 `main` 后，会由 `.github/workflows/deploy-pages.yml` 自动发布到 `https://loccen.github.io/lishangwanglai/`
- 如需本地按 Pages 子路径检查构建结果，可先执行 `PAGES_BASE_PATH=/lishangwanglai/ npm run build`，再执行 `npm run preview`

## 数据约束

- `礼金簿.json` 只作为本地导入样本，不会被打进 `public/` 或 `dist/`
- 第一版不展示原始照片，只展示“第几页、第几条”
- 关系、别名等补充信息统一写进备注，再通过备注搜索
