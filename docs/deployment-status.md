# LNU Life PWA、Android 外壳与 HTTPS 部署现状

> 状态截至：2026-12-18<br>
> 线上地址：<https://lnu-life.ddll.online/><br>
> GitHub 仓库：<https://github.com/CR7-2359/LNU-Life>

## 1. 当前结论

- H5 端已补齐为可安装 PWA，并支持原生 `@media (prefers-color-scheme: dark)` 深色模式；“我的”页收敛为紧凑列表与底部抽屉，桌面安装入口同时提供 **PWA** 与 **Android 安装包（APK）** 两种方式。
- 已从早期 Cloudflare Pages 迁移至独立服务器（Ubuntu + Nginx + Certbot HTTPS）托管静态产物，并已配置 GitHub Actions CI/CD 自动构建与发布；没有自建业务后端或数据库。
- 用户登录、洗澡、洗衣、账单和支付仍由手机直连趣智校园 / 胖乖生活原接口；服务器仅托管静态页面、支付宝收银中转页与 Android APK 下载资源。
- 已补充 Android WebView 原生外壳（`v0.1.2`，支持深色主题、相机权限、支付宝拉起、应用内进度条更新与自动安装）。

## 2. 线上部署信息

| 项目 | 值 |
| --- | --- |
| 托管平台 | 独立 Ubuntu 服务器（Nginx + Let's Encrypt HTTPS，静态目录 `/var/www/lnu-life`） |
| 生产域名 | <https://lnu-life.ddll.online/> |
| 生产分支 | `main` |
| GitHub 仓库 | <https://github.com/CR7-2359/LNU-Life> |
| CI/CD | GitHub Actions（`.github/workflows/ci.yml`：校验 + `rsync` 自动部署 + 冒烟测试） |
| Android 外壳 | `npm run build:android` 生成 `src/static/h5-assets/downloads/lnu-life.apk`（`v0.1.2`） |

说明：

- 向 `main` 推送或合并 PR 后，GitHub Actions 会自动构建 `dist/h5` 并同步至线上服务器，H5 与样式改动立即热更新生效。
- `package.json` 中的 `deploy:h5`（Wrangler）保留用于兼容历史 Cloudflare Pages 部署，不再作为主生产发布路径。
- 其他贡献者如需部署个人测试实例，请使用自己的服务器或托管平台，不要向维护者生产环境部署。

## 3. 已实现内容

### 3.1 “我的”页重构

- 根页面不再展示两个大尺寸登录卡片，只保留一个圆角分组列表：
  - **账号管理**：右侧显示状态摘要（`未登录` / `1/2 已登录` / `2/2 已登录`），点击打开账号管理底部抽屉。
  - **添加到手机桌面**：仅手机 H5 且未安装时显示，列表项只保留一行标题，点击后触发原生安装提示或打开安装指引抽屉。
  - **关于 LNU Life**：右侧显示版本号 `v0.1.0`，点击打开关于抽屉。
- 新增统一底部抽屉容器 `AppSheet`：
  - 从底部升起，最大高度约 `86vh`，中间内容区独立滚动，底部操作区固定并适配 `safe-area-inset-bottom`；
  - 头部支持返回、居中标题、关闭按钮；关闭时销毁内容（`destroyOnClose`），避免隐藏状态残留；
  - 沿用现有 `--color-*` 设计令牌、圆角和字体比例，不引入独立配色。
- **账号管理抽屉**：
  - 趣智校园 / 胖乖生活各一张紧凑卡片，头部显示球形字符标识、平台名、场景说明和登录状态标签。
  - 未登录：简短说明 + 主按钮“登录趣智校园 / 登录胖乖生活”；点击后关闭抽屉并跳转现有登录页，登录成功由原登录页返回“我的”。
  - 已登录：展示用户/学号或手机号、余额卡片（趣智校园：一卡通余额、趣智钱包；胖乖生活：账户余额、店铺余额合计）；胖乖生活有店铺余额时以紧凑明细列表展示各店铺余额。
  - 操作区提供“查看 Token”和“退出登录”；退出仍复用现有二次确认弹窗（显示在抽屉之上）。
  - “查看 Token”在同一抽屉内切换到 Token 子视图：显示风险提示、完整 Token、复制按钮；左上角返回账号列表，右上角可关闭。
- **添加到手机桌面抽屉**：
  - 分 iPhone / iPad 与 Android 指引；内置浏览器（微信、QQ、支付宝等）先提示通过右上角菜单在系统浏览器打开，并提供“复制页面链接”。
  - 增加 Edge 提示：若点击后跳转到系统设置，需允许 Edge 创建桌面快捷方式或安装未知应用后返回重试。
  - 平台无法识别时同时展示 iOS 与 Android 步骤。
- **关于 LNU Life 抽屉**：
  - 展示品牌标识、版本、简介、功能标签（趣智校园·洗澡 / 胖乖生活·洗衣 / PWA·桌面安装）。
  - 提供 GitHub 仓库入口（H5 新标签页打开，失败或小程序端复制链接）与线上地址复制。
  - 展示非官方说明与账号/费用风险声明。

### 3.2 PWA 安装体验

- `manifest.json` 保留 `standalone`、相对 `start_url: ./index.html`、`scope: ./` 和 192 / 512 图标，配置 `lang: zh-CN`。
- `index.html` 包含 `mobile-web-app-capable`、favicon、iOS 主屏幕 meta、主题色与 `apple-touch-icon`。
- 安装状态模块（`src/services/h5/pwa.ts`）：
  - 应用入口提前捕获只触发一次的 `beforeinstallprompt` 并 `preventDefault`；
  - 监听 `appinstalled`，通过 `display-mode: standalone` 与 `navigator.standalone` 判断已安装；
  - 识别 iOS / Android（含 iPadOS 桌面模式）与微信、QQ、支付宝、微博、钉钉内置浏览器；QQ 浏览器不会被当成 QQ 内置浏览器；
  - 原生安装事件仅消费一次，不进入全局 store 或持久化存储。
- 小程序端通过 `process.env.TARO_ENV === 'h5'` 隔离安装入口和浏览器逻辑。

### 3.3 Service Worker 与离线边界

- `npm run build:h5` 在 Taro 构建后运行 `scripts/generate-sw.mjs`，生成带内容哈希版本号的 `dist/h5/sw.js`（缓存名形如 `lnu-life-<hash>`）。
- 预缓存 14 个静态文件：`index.html`、`manifest.json`、`alipay-cashier.html`、图标、全部带哈希 JS / CSS；不缓存 `_headers`、`sw.js`、source map 与 webpack 提取的 `LICENSE.txt`。
- 仅生产 H5 注册相对路径 `./sw.js`；开发模式不注册；注册失败只打印警告，不影响页面使用。
- 缓存策略：
  - 只处理同源 GET；跨域请求和非 GET 请求直接放行，不缓存第三方 API、登录态或支付结果；
  - 页面导航网络优先，离线时回退精确缓存页面，再回退 `index.html`；离线访问 `/alipay-cashier` 或 `/alipay-cashier.html` 时回退收银页缓存；
  - 预缓存静态资源缓存优先，未命中的同源静态资源成功请求后写入运行时缓存；`sw.js` 自身不缓存；
  - 兼容 Cloudflare Pages 对 `.html` 的 308 重定向：预缓存遇到重定向响应时重建可缓存的 200 响应；
  - 新版本 Service Worker 不自动 `skipWaiting`，待旧页面关闭后激活并清理旧版本 `lnu-life-*` 缓存；首次激活后 `clients.claim()`。
- 离线只保证静态应用外壳与收银页 HTML 可打开；登录、设备控制、账单查询和支付必须联网。

### 3.4 支付宝收银页 HTTPS 适配

- `src/services/qiekj/alipay.ts` 在 H5 的 HTTPS 环境下自动把收银页解析为当前页面同目录下 `alipay-cashier.html` 的绝对地址，不写死部署域名，兼容子路径部署。
- HTTP 环境、小程序或显式传入空字符串时继续使用旧 scheme；`ALIPAY_CASHIER_URL` 保留为显式覆盖配置。
- Cloudflare Pages 会把 `/alipay-cashier.html` 308 重定向到 `/alipay-cashier`，该路径已纳入 `_headers` 与 Service Worker 离线回退。

### 3.5 Cloudflare Pages 配置

- 新增 `wrangler` 开发依赖（`^4.176.0`）。
- npm 脚本：
  - `build:h5`: `taro build --type h5 && node scripts/generate-sw.mjs`
  - `dev:h5`: `taro build --type h5 --watch`（不触发 SW 生成）
  - `deploy:h5`: `npm run build:h5 && wrangler pages deploy dist/h5 --project-name lnu-life --branch main`
- `src/static/h5-assets/_headers` 随构建复制到 `dist/h5/_headers`：
  - `/`、`/index.html`、`/sw.js`、`/alipay-cashier`、`/alipay-cashier.html`、`/manifest.json`：`Cache-Control: no-cache`；
  - `/manifest.json`：`Content-Type: application/manifest+json`；
  - `/js/*`、`/css/*`：`Cache-Control: public, max-age=31536000, immutable`。
- `scripts/serve-h5.mjs` 本地预览禁止缓存，并给 manifest 返回 `application/manifest+json`。

### 3.6 仓库卫生与贡献支持

- `.gitignore` 新增覆盖：`.wrangler/`、`.env*`、`.dev.vars*`、`coverage/`、`*.tsbuildinfo`、`.idea/`、`.vscode/`、`*.iml`、`Thumbs.db`、`Desktop.ini`；已有的 `node_modules/`、`dist/`、`.swc/`、`*.log` 保持不变。
- 测试夹具脱敏：
  - 疑似真实手机号统一替换为 `13800000000`；
  - 商品 / SKU / 订单 / 店铺 / 机构编号替换为 `9900000001`、`TEST-ORDER-*`、`TEST-SHOP-0001` 等明显虚构值；
  - 设备 IMEI、machineId、MAC、序列号、房间标识替换为全零或 `TEST*` 占位值；
  - 测试断言同步更新，保持原业务逻辑覆盖不变。
- `QK_APP_SECRET` 为公开第三方客户端协议的请求签名常量，不是用户凭据；仓库 README 已说明来源与不可保密性。离线构建产物 `dist/` 包含编译副本，必须继续保持忽略。
- 新增 `CONTRIBUTING.md`：包含开发命令、提交前检查、隐私脱敏规则、H5/小程序兼容约定、个人部署说明与 PR 建议。
- README 增加 GitHub 仓库链接、贡献入口、目录结构更新与部署安全说明；`package.json` 增加 `repository` / `homepage` / `bugs` 元数据。

## 4. 验证记录

### 4.1 自动化与构建

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm test` | 通过：10 个测试文件，90 项测试 |
| `npm run build:h5` | 通过；生成 14 个预缓存文件；仅保留既有 webpack 资源体积警告 |
| `npm run build:weapp` | 通过；仅资源体积 / 异步分包提示 |
| 单测覆盖 | PWA 平台与内置浏览器识别、standalone、安装事件单次消费与成功/取消/异常/并发；支付宝收银页 URL 解析；既有加密、订单、登录与请求逻辑 |

### 4.2 本地浏览器实测（无头 Chrome）

- `Page.getAppManifest` 无错误，`Page.getInstallabilityErrors` 返回空数组（零安装资格错误）。
- 手机尺寸（390×844、360×640）验证：
  - “我的”页只显示紧凑三行卡片：账号管理 / 添加到手机桌面 / 关于 LNU Life；
  - 账号管理抽屉：未登录两张卡片布局、已登录余额与店铺明细布局、Token 子视图返回/复制栏、退出确认框叠加层级；
  - 添加到手机桌面抽屉：Android 步骤与 Edge 提示、iOS Safari 步骤、微信内置浏览器提示与复制按钮、桌面 UA 隐藏入口；
  - 关于抽屉：完整展示简介、标签、GitHub、线上地址与免责声明，小屏不溢出；
  - 登录按钮关闭抽屉并进入 `#/pages/login/index?platform=qzxy`。
- Service Worker：激活成功并控制页面；缓存包含 14 个预缓存文件，不包含 `_headers` 与 `sw.js`。
- 本地模拟 Cloudflare Pages 308 重定向后 SW 仍可安装，断网重载应用外壳正常，离线访问 `/alipay-cashier` 可返回收银页并提示缺少支付参数。

### 4.3 线上验证

- `https://lnu-life.pages.dev/` 可访问；HTTP 自动 301 跳转到 HTTPS；`/index.html` 308 跳转到 `/` 后 200。
- 响应头验证：
  - `/`：200，`text/html`，`Cache-Control: no-cache`
  - `/manifest.json`：200，`application/manifest+json`，`no-cache`
  - `/sw.js`：200，`application/javascript`，`no-cache`，线上缓存名与本次构建一致
  - `/alipay-cashier.html`：308 → `/alipay-cashier`，最终 200，`no-cache`
  - `/icons/icon-192.png`：200，`image/png`
  - 带哈希 JS / CSS：200，`public, max-age=31536000, immutable`
- 线上页面：新构建的页面 chunk 包含“账号管理 / 添加到手机桌面 / GitHub 仓库 / Edge 提示”等重构标记，确认生产环境已切换到新版本。
- 本地验证环境若遇到 DNS/代理无法访问 `pages.dev`，可切换到手机或其他可访问 Cloudflare 的网络；这属于本地网络环境问题，不是站点部署异常。

## 5. 已知限制与待办

### 5.1 待真机验收（尚未执行）

- [ ] Android Chrome / Edge：点击“添加到手机桌面”触发原生安装确认；Edge 若跳转系统设置，允许“桌面快捷方式 / 安装未知应用”后可完成安装。
- [ ] 桌面图标以 standalone 打开且无浏览器地址栏，检查顶部安全区与底部 tabBar。
- [ ] iPhone Safari：「共享 → 添加到主屏幕」完成安装。
- [ ] 微信 / QQ / 支付宝内置浏览器：提示转系统浏览器、复制链接可用。
- [ ] standalone 模式下“添加到手机桌面”入口隐藏。
- [ ] HTTPS 下相机扫码可申请权限并识别二维码。
- [ ] 支付宝真实支付：`#orderStr` 经 Cloudflare Pages 的 `.html → 无后缀` 重定向后仍能拉起收银台并回传结果。
- [ ] 真机账号：登录后余额/店铺明细展示、查看并复制 Token、退出登录二次确认。

### 5.2 边界与环境

- **离线范围**：只缓存静态应用外壳；API、登录态、账单、支付结果不在缓存范围内，断网无法控制设备或付款。
- **默认域名可达性**：当前使用 Cloudflare 默认 `*.pages.dev`，部分网络可能较慢或不稳定；尚未绑定自定义域名。绑定只需在 Pages 项目设置中添加域名，代码与 manifest 无需调整。
- **安装状态判断**：已安装状态依赖 standalone 运行模式与浏览器安装事件；安装后若重新在普通浏览器标签页打开，“添加到手机桌面”入口可能再次显示，属于浏览器能力限制。
- **未接入 CI**：当前为手动构建并由维护者本机 Wrangler 上传；贡献者需使用自己的 Pages 项目部署。

## 6. 关键文件索引

| 文件 | 作用 |
| --- | --- |
| `src/pages/mine/index.tsx` | 紧凑版“我的”页与三个抽屉的状态调度 |
| `src/pages/mine/components/AccountSheet.tsx` | 账号管理、余额/店铺明细、Token 子视图 |
| `src/pages/mine/components/DesktopGuideSheet.tsx` | 添加到手机桌面分平台指引与 Edge 提示 |
| `src/pages/mine/components/AboutSheet.tsx` | 关于 LNU Life、GitHub、线上地址与声明 |
| `src/components/AppSheet.tsx` | 统一底部抽屉容器（返回/关闭、滚动区、底部操作区） |
| `src/constants/appInfo.ts` | 应用版本、GitHub 与线上地址常量 |
| `src/services/h5/pwa.ts` | 安装状态检测、事件捕获、原生提示、平台/内置浏览器识别、SW 注册 |
| `src/index.html`、`src/static/h5-assets/manifest.json` | PWA 元信息与 manifest |
| `scripts/generate-sw.mjs` | 构建后生成版本化 Service Worker 与预缓存清单 |
| `src/static/h5-assets/_headers` | Cloudflare Pages 缓存与 MIME 响应头 |
| `scripts/serve-h5.mjs` | 本地预览静态服务器（no-store、manifest MIME） |
| `src/services/qiekj/alipay.ts` | 收银页 HTTPS 地址自动解析与旧 scheme 回退 |
| `tests/pwa.test.ts`、`tests/qiekj-alipay.test.ts` | PWA 与收银页地址相关单测 |
| `tests/qiekj-order.test.ts`、`tests/qzxy-devices.test.ts` | 已脱敏的订单与设备测试夹具 |
| `CONTRIBUTING.md`、`README.md`、`.gitignore` | 贡献指南、项目说明与忽略规则 |
| `package.json`、`package-lock.json` | 构建 / 部署脚本、仓库元数据与 Wrangler 依赖 |

## 7. 常用命令

```powershell
cd <仓库目录>
npm run typecheck
npm test
npm run build:h5
npm run preview:h5   # http://localhost:8787
npm run build:weapp
npm run deploy:h5    # 维护者部署到 https://lnu-life.pages.dev/
```

首次在新电脑部署前需完成 Cloudflare 登录（确保浏览器与终端都能访问 Cloudflare）：

```powershell
node .\node_modules\wrangler\bin\wrangler.js login
node .\node_modules\wrangler\bin\wrangler.js whoami
```

`lnu-life` 项目已存在时不要再执行 `pages project create`；直接 `npm run deploy:h5` 即可。贡献者请使用自己的 Cloudflare Pages 项目名。
