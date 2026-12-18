# 参与贡献

欢迎提交 Issue 和 Pull Request，一起完善 LNU Life。本项目是非官方校园生活客户端，与趣智校园、胖乖生活及岭南师范学院无关联。

## 开发环境

- Node.js >= 18（开发环境使用 Node 24 / npm 11）
- 仓库自带 `.npmrc`（npmmirror 源 + `legacy-peer-deps=true`）

```powershell
npm install
```

## 常用命令

```powershell
npm run dev:h5        # H5 开发构建监听（不注册 Service Worker）
npm run build:h5      # 构建 H5 + manifest + _headers + sw.js，输出到 dist/h5
npm run preview:h5    # 本地预览 dist/h5：http://localhost:8787
npm run dev:weapp     # 微信小程序开发构建监听
npm run build:weapp   # 构建微信小程序，输出到 dist/weapp
npm run build:android # 构建 Android WebView APK，输出到 src/static/h5-assets/downloads/lnu-life.apk
npm run typecheck     # TypeScript 类型检查
npm test              # Vitest 单元测试
```

`dist/h5/sw.js` 由 `scripts/generate-sw.mjs` 在 H5 构建后自动生成，不要手动修改构建产物。

## 提交前检查

- 运行 `npm run typecheck`、`npm test`、`npm run build:h5`。
- 如果改动涉及小程序端逻辑，同时运行 `npm run build:weapp`。
- 涉及界面改动时，至少在手机尺寸（约 390×844）下检查 H5 页面，并确认不破坏底部安全区和 tabBar。
- 不要把真实账号、登录 Token、Cookie、手机号、学号、姓名、IMEI、MAC 地址、设备序列号、真实订单号/店铺号、个人路径或代理配置写入代码、测试、文档或截图。
- 测试和示例数据请使用明显的虚构值，例如 `13800000000`、`TEST-ORDER-0001`、`TEST-SHOP-0001`、`TEST00000001`。
- 不要提交 `node_modules/`、`dist/`、`.swc/`、`.wrangler/`、`.env*`、`.dev.vars*`、日志文件、IDE 配置或包含个人信息的截图。
- `src/services/qiekj/client.ts` 中的 `QK_APP_SECRET` 是公开第三方客户端协议的请求签名常量，不是用户凭据；不要向仓库添加任何真实用户 Token 或私有部署密钥。

## 代码约定

- 一套代码同时面向 H5 与微信小程序；浏览器专属逻辑（`window`、`document`、Service Worker 等）必须用 `process.env.TARO_ENV === 'h5'` 或 `typeof window !== 'undefined'` 保护。
- 样式复用 `src/styles/tokens.css` 中的颜色变量和现有间距/圆角体系，避免引入无关的新配色。
- 组件放在 `src/components/`（通用）或 `src/pages/<page>/components/`（页面私有）；应用信息、公开链接等常量集中在 `src/constants/appInfo.ts`。
- 第三方接口逻辑放在 `src/services/`，不要直接在页面组件里拼接请求。
- 修改业务逻辑时优先补充或更新 `tests/` 中的单元测试。

## 部署说明

维护者的线上地址是 <https://lnu-life.ddll.online/>，托管在独立 Nginx HTTPS 服务器，并已配置 GitHub Actions CI/CD（`.github/workflows/ci.yml`）：

- 向 `main` 或 `dev` 分支推送或发起 PR 时，会自动运行 `npm run typecheck`、`npm test` 与 `npm run build:h5`。
- 合并或推送到 `main` 分支后，流水线会自动将 `dist/h5` 同步部署到线上服务器并执行冒烟校验。
- 若改动了 `android/` 原生外壳代码，需在本地运行 `npm run build:android`，并同步更新 `android/app/build.gradle` 与 `src/static/h5-assets/downloads/android-version.json` 的版本号。
- 贡献者如需自行预览或测试部署，请使用自己的静态托管服务器或域名，不要向维护者生产环境部署。

详见 [README.md](README.md) 的线上部署章节。

## Pull Request 建议

1. 一个 PR 聚焦一个明确问题，说明改动目的、用户可见变化和验证方式。
2. 附带界面截图时请使用虚构数据，并确认截图中不含真实账号或 Token。
3. 确认测试、类型检查和 H5 构建通过；如影响小程序端，也请说明构建结果。
4. 不提交与本次改动无关的日志、构建产物或格式化噪音。