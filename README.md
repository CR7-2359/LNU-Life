# LNU Life

面向岭南师范学院的**校园洗澡 + 洗衣一体化**非官方客户端：用 **趣智校园** 控制宿舍热水器洗澡，用 **胖乖生活** 扫码选套餐并支付校园自助洗衣机。

网页链接：<https://lnu-life.ddll.online> · 参与贡献请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

> ⚠️ 本项目是非官方客户端，仅供学习交流。所有设备控制、计费与支付都由趣智校园 / 胖乖生活平台完成；接口来自平台官方客户端（参考 linyu、pangguai-ios、qiekj-android 等开源实现），可能随时变化。账号、设备与费用风险由使用者自行承担。

## 功能范围（v1 核心闭环）

| 模块 | 平台 | 已实现 |
| --- | --- | --- |
| 洗澡 | 趣智校园 `v3-api.china-qzxy.cn` | 手机号登录（短信验证码 / 密码）或 Token 登录、登录后自动从官方账单记录获取常用热水器（取不到再扫码或手动输入 12 位设备号添加）、一键开始（自动恢复自己的进行中订单）、计时与自动关停倒计时、结束使用（关阀 + 订单复核）、消费金额查询（厘→元）、关阀后金额待确认时进入「待对账」并可重新查询、账号信息/学号/学校/钱包余额、近 3 个月洗澡账单（合并展示，默认收起、可展开/收起） |
| 洗衣 | 胖乖生活 `userapi.qiekj.com` | 手机号 + 短信验证码登录或 Token 登录、最近使用的洗衣机、扫码或粘贴二维码内容识别设备、套餐选择、**余额支付**（`payType=2`，仅设备真实开通且余额充足；零元单如桶自洁固定走此结算）、**支付宝支付**（`payType=13`：创建待支付订单 → `prePay` 取 `orderStr` → `alipays://` 拉起支付宝收银台 → 付完切回自动查单确认）、待支付订单查询结果 / 重试支付 / 撤销、支付结果回查、洗衣订单（虚拟列表，默认收起、可展开/收起）与洗涤进度倒计时、账户余额与店铺余额 |
| 我的 | — | 账号管理抽屉（两个平台账号独立登录、余额信息、查看 / 复制 Token、退出登录）、添加到手机桌面（提供 PWA 与 Android APK 双方式）、Android 端检查更新（支持启动检查与手动检查）、关于 LNU Life（GitHub、线上地址与免责声明） |

**明确不做**：饮水机、微信支付（`payType=32` 返回的微信 App 支付参数只能由胖乖官方 App 调起，已移除微信支付入口）、蓝牙扫描与蓝牙水表直连、MQTT 推送、前台常驻服务、桌面小组件 / 控制中心磁贴、使用码、背景装扮、插件系统、iOS 原生包。

## 技术栈

- [Taro 4.3.3](https://docs.taro.zone/) + React 18 + TypeScript + Webpack 5
- 一套代码同时构建 **H5 网页 / 可安装 PWA**（支持「添加到手机桌面」、standalone 启动、静态应用外壳离线与 `prefers-color-scheme` 原生深色模式）与 **微信小程序**（`weapp`），并配套 **Android WebView 原生外壳**（`android/`，支持深色主题、相机权限、支付宝协议拦截、应用内进度条更新与自动安装）
- 无自建后端：请求从用户设备直连两个平台接口；登录凭证只保存在本机存储
- 纯 JS 的 MD5 / SHA-256 实现，H5 与小程序共用
- H5 浏览器扫码：`getUserMedia` + `jsqr`（微信小程序内使用 `Taro.scanCode`）
- 虚拟列表：自研 `VirtualList`（前缀和 + 视口窗口渲染，仅挂载可见行附近）
- 单元测试：`vitest`

## 目录结构

```
.github/workflows/ci.yml      # GitHub Actions CI/CD（校验 + 部署 dist/h5 到线上服务器）
android/                      # Android WebView 原生外壳工程（Gradle）
config/                       # Taro 构建配置（H5 + weapp）
scripts/build-android.mjs     # 构建 Android Release APK 并同步到 H5 下载目录
scripts/serve-h5.mjs          # 本地预览 dist/h5 的静态服务器（非生产）
scripts/generate-sw.mjs       # H5 构建后生成带版本号的 dist/h5/sw.js
src/
  app.ts / app.config.ts      # 应用入口、页面与 tabBar 配置
  styles/                     # 设计令牌（含深色模式）、基础规则、复合组件与页面样式
  index.html                  # H5 模板（含 PWA manifest / 主题色 / color-scheme）
  assets/tabbar/              # tabBar 图标（PNG）
  static/h5-assets/           # 复制到 dist/h5 的 manifest.json、图标、收银页、_headers 与 downloads/（APK + 版本清单）
  components/ui.tsx            # 页面外壳、反馈弹窗与复合 UI 组件
  components/AppSheet.tsx      # 手机端统一底部抽屉容器
  components/VirtualList.tsx   # 轻量虚拟列表（支持固定 / 可变行高，H5 + 小程序）
  components/QrScannerOverlay.tsx   # H5 相机扫码浮层
  constants/appInfo.ts         # 应用版本、GitHub 与线上地址常量
  pages/
    shower/                   # 洗澡（tab）
    laundry/                  # 洗衣（tab）
    mine/                     # 我的（tab；账号管理 / 安装指引 / 关于抽屉）
    login/                    # 登录（?platform=qzxy|qiekj）
    laundry-pay/              # 洗衣套餐选择 + 余额 / 支付宝支付（?goodsId=）
  services/
    shared/                   # crypto / money / time / qr / request / storage
    h5/                       # PWA 安装状态、平台识别与 Service Worker 注册
    qzxy/                     # 趣智校园：client、auth、token、shower、account、types
    qiekj/                    # 胖乖生活：client、auth、laundry、types
  store/                      # 极简全局 store（createStore + qzxyStore + qiekjStore）
tests/                        # vitest 单元测试（90 项，使用虚构测试数据）
docs/                         # 部署与 PWA 现状文档
CONTRIBUTING.md               # 贡献指南与提交前隐私检查
```

## 快速开始

环境：Node.js ≥ 18（开发时使用 Node 24 / npm 11）。仓库自带 `.npmrc`（npmmirror 源 + `legacy-peer-deps=true`）。

```bash
npm install
```

### H5 网页与 PWA

```bash
npm run dev:h5        # 开发服务器（不注册 Service Worker）
npm run build:h5      # 产物输出到 dist/h5，并生成 manifest、_headers 与 sw.js
npm run build:android # 构建 Android WebView Release APK 并输出到 src/static/h5-assets/downloads/lnu-life.apk
npm run preview:h5    # 本地预览 dist/h5： http://localhost:8787 （可用 PORT=xxxx 改端口）
```

H5 产物是纯静态文件，并带有手机端 PWA 安装能力与 Android APK 下载入口：

- 「我的」页在手机浏览器中显示「添加到手机桌面」。Android 手机可自由选择**下载安卓安装包（APK）**或**安装 PWA 到桌面**；iPhone / iPad 则展示 Safari 添加步骤；Android WebView 客户端内会自动隐藏该入口，并展示「检查安卓端更新」。
- 微信、QQ、支付宝等内置浏览器无法直接安装或下载 APK，会提示先通过右上角菜单在系统浏览器打开，并支持复制当前页面链接。
- `manifest.json` 配置 `standalone`、相对 `start_url` / `scope`、`lang` 和 192/512 图标；`index.html` 包含 iOS / Android 主屏幕元信息、favicon 与 `color-scheme`。
- `npm run build:h5` 在 Taro 构建后生成带内容哈希版本号的 `dist/h5/sw.js`，预缓存 HTML、JS、CSS、图标、manifest 和 `alipay-cashier.html`（不缓存 `downloads/` 下的 APK 与版本清单）；仅生产 H5 注册 Service Worker，开发模式不注册。
- 离线只保证静态应用外壳可打开，登录、洗澡、洗衣、账单和支付接口始终联网，不缓存 API 数据或凭证。导航请求网络优先；新版本 Service Worker 等旧页面关闭后再激活并清理旧缓存，避免正在使用的页面加载旧分包失败。

> 浏览器相机扫码和 PWA 安装都要求 **HTTPS 或 localhost**（`getUserMedia` 限制）；裸 `http://局域网IP` 时点击扫码会提示无法打开相机，此时请使用「手动输入设备号 / 二维码内容」。手动输入在所有环境都可用。

#### 线上部署与自动发布（Nginx + GitHub Actions CD）

项目线上地址为 <https://lnu-life.ddll.online/>，由独立服务器上的 Nginx + Let's Encrypt（Certbot）提供静态文件托管与 HTTPS 服务，并配置了 GitHub Actions CI/CD（[.github/workflows/ci.yml](.github/workflows/ci.yml)）：

- **自动发布**：向 `main` 分支合并或推送代码后，GitHub Actions 会自动运行 `npm run typecheck`、`npm test`、`npm run build:h5`，并通过 SSH + `rsync` 将 `dist/h5` 同步至线上服务器后执行冒烟检查。
- **Android 外壳更新**：H5 网页与样式修改通过热更新自动生效；仅当修改 `android/` 原生代码时，需在本地执行 `npm run build:android` 并同步更新 `android/app/build.gradle` 与 `src/static/h5-assets/downloads/android-version.json` 的版本号。
- **缓存与 MIME 头**：Nginx 对 `index.html`、`sw.js`、`manifest.json`、`alipay-cashier.html`、`android-version.json` 与 `.apk` 设为 `no-cache`，对带哈希的 `/js/` 和 `/css/` 设置 1 年 `immutable` 缓存（`src/static/h5-assets/_headers` 保留相同规则供静态平台使用）。

> 更完整的实施、验证与待办记录见 [docs/deployment-status.md](docs/deployment-status.md)；贡献与提交前脱敏规范见 [CONTRIBUTING.md](CONTRIBUTING.md)。

### 支付宝收银页

支付宝 App 支付需要把 `orderStr` 交给支付宝内的网页调起收银台（`alipays://platformapi/startapp?appId=20000067&startMultApp=YES&url=<HTTPS 收银页>#orderStr=…&amount=…`）。仓库已内置静态收银页 `src/static/h5-assets/alipay-cashier.html`，构建 H5 时会自动复制到 `dist/h5/alipay-cashier.html`。

部署到 HTTPS 后无需手填域名：H5 会自动把收银页地址解析为当前页面同目录下 `alipay-cashier.html` 的绝对地址（例如 `https://lnu-life.ddll.online/alipay-cashier.html`）；部署在子路径时也按当前目录解析。如需改用其他地址，可将 `src/services/qiekj/alipay.ts` 的 `ALIPAY_CASHIER_URL` 设为完整 HTTPS 地址后重新构建。

HTTP、显式传入空地址或微信小程序环境仍降级为旧 scheme（`alipays://platformapi/startapp?appId=20000125&orderSuffix=<orderStr>`），不需要任何部署，但需要真机验证是否仍可用。无论哪种方式，点「支付宝支付」后如果未自动打开支付宝，页面都会停在「订单已创建，请用支付宝支付」指引页，可点「打开支付宝付款」重试或撤销订单。
### 微信小程序

```bash
npm run build:weapp   # 产物输出到 dist/weapp（或 npm run dev:weapp 监听）
```

1. 打开微信开发者工具 → 导入项目 → 目录选择本仓库根目录（`project.config.json` 已配置 `miniprogramRoot: dist/weapp/`、`appid: touristappid`）。
2. 在「详情 → 本地设置」勾选 **不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书**（开发阶段必须，因为接口域名 `v3-api.china-qzxy.cn`、`userapi.qiekj.com` 不属于当前小程序）。
3. 注意：正式发布的小程序要求在微信公众平台把 `request` 合法域名配置为自己的域名，而这两个第三方域名无法由你配置，因此**小程序端只适合测试号 / 开发工具 / 体验版自用**；对外发布的应是 H5 网页版。
4. 小程序端扫码使用原生 `Taro.scanCode`；H5 相机扫码浮层不会在小程序里出现。

### 测试与类型检查

```bash
npm test              # vitest：crypto/money/time/qr + 订单归属判定 + 胖乖签名与数据归一化
npx tsc --noEmit      # TypeScript 类型检查
```

## 核心逻辑说明（照搬参考项目的关键规则）

### 洗澡（趣智校园）

- **认证参数**：登录响应给出 `loginCode / userId / accountId / projectId / telephone`。每个请求自动附带 `loginCode, userId, accountId, projectId, telephone, telPhone, phoneSystem=android, version=6.5.28`（GET 放 query，POST 放 form），并带请求头 `Config-Project`、`Config-Keys`。
- **短信登录**：`secret = MD5(手机号前3位 + 后4位 + "klcx")`；`GET /user/verification/code/get`，`POST /user/registerAndLogin`（`type=5`）。
- **密码登录**：`password = MD5(明文) 取后 10 位转大写`；`POST /user/login`。
- **设备查询**：二维码 `KLCXKJ-Water,W,<12位MAC>` → 取最后一段 12 位十六进制 → `GET /device/info/mac?macAddress=...`（依次尝试大写 / 小写 / 带冒号）→ 得到 `snCode`、`deviceName` 等，保存为常用设备。
- **常用热水器自动获取**：首次进入洗澡页（或刚登录）时，查询近 3 个月账单 `GET /order/query/account/bill/list?month=yyyy-MM&billRequestType=2` → 取账单里的 `deviceId`（只保留热水表消费）→ `GET /device/info/id?deviceId=...` 补齐 `snCode`、`macAddress`、设备名与预扣金额，自动加入常用设备；官方记录为空或获取失败时，保留扫码 / 手动输入添加入口。同步成功后按账号记住状态，手动删除的设备不会再次自动出现。
- **开始洗澡**：
  1. `POST /order/tcpDevice/query/rateOrder/using` 查进行中订单：属于自己 → 直接恢复（`status=resumed`）；他人占用 → 提示「设备正在被他人使用」；网络失败或归属不明 → 不开始。
  2. `POST /order/tcpDevice/downRate/rateOrder`（`xfModel=0&snCode=...`）下发开阀。
  3. 每 700ms 轮询 `POST /order/tcpDevice/query/downRateResult`（最多 9 次），当 `success && (state===0 || result===0 || orderNo 非空)` 视为开启成功，拿到 `orderNo`，同时读取 `autoDisConTime` 作为闲置自动关闭倒计时（若服务端不返回则不显示）。
  4. 活跃订单（`snCode, orderNo, startedAt, autoDisconSeconds`）持久化到本机；App 重开后恢复计时。
- **巡检**：洗澡页可见时每 15 秒 `queryUsing` 一次；订单消失（自动关停或别处关掉）→ 清理本地状态并结算；网络失败一律视为「未知」，**绝不**误判为已结束。H5/小程序离开页面后 JS 定时器会被系统暂停，因此页面提示「保持本页面打开」。
- **结束洗澡**：先核对原订单状态 → `POST /order/tcpDevice/closeOrder`（`snCode, orderNo`，`success` / `errorCode=307` / 文案含「已在」都进入复核）→ 每 1 秒 `queryUsing` 复核原订单，最多 9 次且在 9 秒预算内。复核确认「设备空闲 / 订单被替换 / 归属他人」才算关闭成功并清理本地状态；超时或网络失败显示「关闭结果未确认」，保留重试入口。
- **结算**：`POST /order/consumeOrder/result/query`（`snCode, orderNo`）返回的 **`consumeMoney` 单位是厘**（1 元 = 1000 厘），显示时 ÷1000。轮询 3 次优先等待正数金额；若轮询结束仍明确返回 `0`，按 `¥0.00` 已结算处理（弹窗显示「本次未产生消费」）；查询失败、数据为空或字段缺失时，弹窗显示「金额待确认」并记入「待对账」，可重新查询或手动忽略（账单列表里同名字段单位是元）。
- **账户信息**：`GET /account/info`（姓名、学号）、`GET /settlement/campus/userInfo`（一卡通真实余额，需要 `telPhone` 参数；未签约时可能没有 amount）、`GET /account/wallet`、`GET /project/info/triple`（学校名）、`GET /order/query/account/bill/list?month=yyyy-MM&billRequestType=2`（账单，单位元）；页面合并展示近 3 个月账单并按消费时间倒序排列，不按月筛选。

### 洗衣（胖乖生活）

- **签名请求头**：`sign = lower_hex(SHA256("appSecret=<secret>&channel=android_app&timestamp=<ms>&token=<token>&version=1.143.0&<path>"))`，`Version: 1.143.0`，`channel: android_app`，`Authorization: <token>`，`timestamp`；表单里同时带 `token`。`appSecret` 来自公开客户端 pangguai-ios（所有开源实现都内置该值，前端代码可见属于已知风险）。
- **登录**：`POST /common/sms/sendCode`（`phone, template=1`）；`POST /user/reg`（`channel=android_app, phone, verify`）→ `data.token`。
- **扫码识别**：二维码形如 `https://h5.qiekj.com/skip?Company=qiekj&CommunicateType=1&Ver=4&NQT=<uuid>`；把 query 中的 `NQT/Company/CommunicateType/Ver/keepUsing` 原样提交到 `POST /goods/scan/v2` → `data.id` 即 `goodsId`（手输的裸机器码会依次尝试 `NQT`、`SN` 字段）。
- **设备与套餐**：`POST /goods/normal/details`（`goodsId`）→ `orgId, soldState, deviceErrorCode, deviceErrorMsg, announcementContent, payTypes...`；`POST /goods/normal/skus`（`goodsId`）→ 套餐列表 `skuId, name, feature, price, unit, stockState`。`soldState !== 1` 或存在故障码时禁止下单。
- **结算预览与下单前检查**：先 `POST /trade/preview/v2`（`items` 为 `[{"goodsId":"...","skuId":"...","soldType":1,"amount":1,"num":1}]` 的 JSON 字符串，`promotions=""`，`isAutoSelectPromotion=0`）核对 `realPrice` 必须与所选套餐标价一致；再 `POST /trade/check_device_status`（`goodsId`）确认 `health=true`，若返回 `msgId` 则每秒 `POST /machine/sync`（`msgId`）直到 `data=true`（最多 10 次）。
- **下单**：`POST /trade/create`，`items` 为上述数字字段的 JSON 字符串（`soldType/amount/num` 必须是数字），`promotions` 必须传**空串**；返回 `data.orderId` / `data.tradeNo`（两者相同）。⚠️ 2026-12-16 实测：带 `oldPromotionId=3482` 的旧促销 JSON 会被服务端拒绝（`code=-1`「下单异常，请稍后再试」），传空串即可成功（与 Cleanwash v1.3.2 的请求一致）。若返回 `code=2128` 说明有未支付订单挡住了新单（`data.incompleteOrderId/No`），需先处理旧单。
- **支付方式（以设备真实开通渠道为准）**：`POST /pay/ticket/getAvailablePayTypeList`（`goodsId, shopId, orgId, imei, categoryCode`）返回设备可用渠道——C914 实测只有 `13 支付宝支付（默认）` 与 `32 微信支付`，**没有 `2 余额`**（胖乖的「余额 / 小票」主要用于饮水机等场景；洗衣能否用余额取决于网点是否开通 `payType=2`）。`decideQiekjPayMethod` 据此决定：零元单（桶自洁等）始终走 `payType=2` 结算 0 元；付费单仅在设备开通余额且余额充足时走余额支付，否则设备开通支付宝（`payType=13`）时走支付宝支付；都没开通则提示去官方 App（已移除微信支付入口）。
- **余额支付与零元订单**：`POST /pay/unify/pay`（`orderNo=orderId, payType=2`）；零元订单（如桶自洁）先 `POST /pay/unify/prePay`（`orderNo, payType=2, againFlag=1`，钱包渠道返回占位 `prepayParam:"111111"`）再调用 `pay`；`pay/unify/pay` 即使 `code=0` 也可能在 `data.orderId === "-1"` 时表示被拒绝。`POST /order/pay_status`（`orderNo, payType=2`）返回布尔用于回查。支付成功后服务端启动洗衣机；支付失败时订单保留为待支付，可在 App 内重试或 `POST /order/cancel`（`orderId`）撤销（未支付不扣费）。
- **支付宝支付**：设备未开通余额支付或余额不足时点「支付宝支付」→ 先确认设备支持 `payType=13`，再走同样的 结算预览 → 设备检查/握手 → `/trade/create` 创建**待支付订单**（不调用 `/pay/unify/pay`），本地待支付订单记 `payChannel: "alipay"` → 调 `POST /pay/unify/prePay`（`orderNo, payType=13, againFlag=1`）取 `orderStr`（`alipay.trade.app.pay`），校验 `method` / `app_id` / `sign` / `biz_content` 且 `biz_content.total_amount` 与后台结算价 `realPrice` 一致 → 通过 `alipays://` deep link 拉起支付宝收银台。拉起方式（`src/services/qiekj/alipay.ts` 的 `buildAlipayDeepLink`）：配置了 `ALIPAY_CASHIER_URL` 时用 `alipays://platformapi/startapp?appId=20000067&startMultApp=YES&url=<收银页>#orderStr=…&amount=…`（Cleanwash 验证过的方案，收银页 `alipay-cashier.html` 随 `dist/h5` 一起部署）；未配置时降级为旧 scheme `alipays://platformapi/startapp?appId=20000125&orderSuffix=<orderStr>`（需真机验证）。回查：`POST /order/detail`（`orderNo, orderId`）的 `orderStatus` 为 2（使用中）/ 3（已完成）即已支付，1 为已失效；否则再查 `POST /order/pay_status`（`orderNo, payType=13`）。页面在 `visibilitychange` / `focus`（H5）、`useDidShow`（小程序）时立即查单，页面可见期间每 5 秒查一次；确认已支付后清除本地挂单并显示支付成功。`prePay` 返回 `code=2011` 提示请求过于频繁，`payTypeList` 非空表示渠道未开通；仅 H5 能拉起支付宝（微信小程序内会提示到手机浏览器打开）。旧本地数据里的 `payChannel: "wechat"` 初始化时迁移为 `"alipay"`。- **订单列表**：`POST /order/list`（`page, pageSize, orderStatus=""`）→ `data.items`；`orderStatus`：0 待支付 / 1 已超时 / 2 已支付 / 3 已完成 / 4 已取消 / 5 退款中 / 6 已退款。洗涤进度 = `createTime + markMinutes`（仅展示，实际以洗衣机面板为准）。
- **余额**：`POST /user/info`（账户余额）、`POST /user/astrict/list`（店铺受限余额，机器实际扣款来源）。

### Token 登录与查看 Token

- **入口**：登录页（`pages/login`）的登录方式切换为「验证码 / 密码 / Token」；已登录后可在「我的」两个账号卡片的 **查看 Token** 按钮打开弹窗，查看并一键复制（`Taro.setClipboardData`）。
- **胖乖生活**：`POST /user/reg` 返回的 `data.token` 就是 token。登录页「Token」粘贴后先调用 `POST /user/info` 校验并读取手机号 / 余额，成功后写入本地并刷新最近设备、订单与余额；失效（`code=2/401` 或提示未登录 / token 失效）时提示「Token 无效或已过期」，不保留登录态。
- **趣智校园**：接口没有单一 token 字段，会话由 `loginCode / userId / accountId / projectId / telephone` 五个字段组成。本 App 把五个字段打包成一段 JSON 作为 Token（如 `{"loginCode":"...","userId":"...","accountId":"...","projectId":"...","telephone":"..."}`）；「查看 Token」显示的就是这段文本，登录页「Token」粘贴后先调用 `GET /account/info` 校验 `loginCode`，有效则建立会话并刷新姓名、学号、一卡通余额、学校名。解析时也兼容 `loginCode=...&userId=...` 查询串写法与 `telPhone` 等别名，字段缺失会给出明确提示。
- **安全**：Token 等同于账号登录凭证，弹窗内已提示不要发给他人；本地仍为明文存储，退出登录会清除。
### 关于「照搬逻辑」的差异说明

- `qiekj-android` 实现的是胖乖生活**饮水机**（`/goods/water/unlock`、`/goods/water/sync`），并不是洗衣机。洗衣模块的协议来自 `pangguai-ios`（`233576/pangguai-ios`）与 `Fake-qiekj`（`/goods/scan/v2`、`/goods/normal/details`、`/goods/normal/skus`、`/trade/create`、`/pay/unify/pay`、`/order/pay_status`、`/order/list`、`/order/cancel`）。
- 洗澡模块按计划照搬 `linyu`（`yehu-imei/linyu` v3.2.2）的云端流程；未移植其蓝牙直连水表、蓝牙扫描、MQTT、前台服务、小组件、插件系统等。

## 真机验证清单（需要真实账号与设备，尚未由自动化验证覆盖）

本仓库的自动化验证仅为编译、单元测试与无网络的 H5 渲染冒烟测试；以下需要你在岭南师范学院真实环境逐项确认：

1. 趣智校园：发送短信验证码是否成功（若被风控，可切换「密码登录」）；登录后姓名 / 学号 / 学校名 / 一卡通余额是否正确。
2. 洗澡：扫描/输入真实热水器二维码 → 添加成功 → 开始 → 确认出水、计时正确 → 结束 → 消费金额与官方 App 账单一致（特别核对「厘→元」1000 倍换算）；若服务端返回 `autoDisConTime`，确认倒计时显示；若余额未签约，确认界面显示「—」而不是报错。
3. 洗澡异常路径：设备被他人占用时的提示；断网时结束使用显示「关闭结果未确认」；快速开关（开阀后马上结束）时 orderNo 能否拿到。
4. 胖乖生活：短信验证码登录；最近设备列表；扫码 / 粘贴二维码内容识别洗衣机；套餐价格与官方一致；余额支付成功启动洗衣机；余额不足时的失败提示与「重试支付 / 撤销订单」；`code 2128` 未支付订单提示。支付宝支付：余额不足或设备未开通余额时点「支付宝支付」→ 创建待支付订单 → 拉起支付宝收银台付款 → 切回本页应自动变为「支付成功」；若订单已失效应提示并清除挂单。
5. 微信开发者工具：导入项目 → 勾选不校验合法域名 → 预览真机扫码与支付流程。
6. PWA 真机（HTTPS）：Android Chrome / Edge 在「我的 → 添加到手机桌面」触发原生安装或进入指引，桌面图标以 standalone 打开；iPhone Safari 按指引「共享 → 添加到主屏幕」；微信 / 支付宝内置浏览器提示转系统浏览器且可复制链接；检查安全区与 tabBar；HTTPS 下相机扫码正常；断网重载仍能打开静态应用外壳并显示网络错误。
7. Token 登录：在已登录设备的「我的 → 账号管理 → 查看 Token」复制（分别测试趣智校园 / 胖乖生活）→ 退出登录 → 在登录页选择「Token」粘贴 → 应直接登录成功并显示与之前一致的账号信息；粘贴错误 / 过期 Token 时应提示「Token 无效或已过期」且不保留登录态。

## 已知限制与风险

- **接口为逆向所得**：两个平台都可能调整字段、路径或签名；失败时请对照 `src/services/**` 单独修改。
- **前端内置 `appSecret`**：胖乖生活请求签名密钥在 H5/小程序代码中可见，不能当作秘密；仅用于个人自用。
- **H5 没有后台巡检**：切到后台 / 锁屏后浏览器会暂停定时任务，无法在离开页面后自动发现订单结束或自动关阀；页面中已明确提示。
- **PWA 离线范围**：Service Worker 只缓存静态应用外壳，不缓存接口、登录态或支付结果；断网时无法控制设备、查询账单或完成支付。
- **安装状态限制**：已安装判断依赖 standalone 运行模式与浏览器安装事件；用户安装后若重新在普通浏览器标签页打开，入口可能再次显示。
- **独立域名直连**：已从早期的 `pages.dev` 迁移至自定义域名 <https://lnu-life.ddll.online/>（海外独立服务器 Nginx 直连），减少国产手机浏览器对公共子域名的默认拦截。
- **微信小程序域名白名单**：第三方接口域名无法在正式小程序后台配置，正式发布不可行（见上文）。
- **挤号**：趣智校园同一账号仅允许一处登录，在本 App 登录会使官方 App 下线（反之亦然）。
- **胖乖生活支付方式**：余额支付在 App 内完成（`payType=2`，仅设备真实开通且余额充足；零元单固定走此结算）；付费单走**支付宝支付**（`payType=13`，`prePay` 返回 `alipay.trade.app.pay` 的 `orderStr`，用 `alipays://` 拉起支付宝收银台，付完回来自动确认）。微信支付入口已移除（`payType=32` 返回的是微信 App 支付参数 `Sign=WXPay`，只能由胖乖官方 App 调起）。微信小程序内无法拉起支付宝，会提示到手机浏览器打开；旧 scheme 拉起方式需真机验证。
- **登录凭证存储**：使用 `Taro.setStorageSync`（H5 → localStorage，小程序 → storage）明文保存；请勿在公共设备上登录。本 App 不向任何第三方服务器上传凭证。**Token 等同账号密码**：趣智校园 Token 内含 `loginCode` 等会话字段，胖乖生活 Token 为原始登录 token，请勿截图或转发给他人。
- **未实现的界面入口**：`laundry-pay` 页面如果直接刷新会重新加载设备（需已登录胖乖生活账号）。

## 参与贡献

欢迎提交 Issue 和 Pull Request。开发前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)，并遵守以下约定：

- 不要在代码、测试、文档或截图中放入真实手机号、学号、姓名、账号 Token、订单号、设备号、MAC 地址、个人路径或代理配置；测试数据请使用明显的虚构占位值。
- 不要提交 `.env*`、`.dev.vars*`、`.wrangler/`、日志、`dist/`、`node_modules/` 等本机文件。
- 提交前运行 `npm run typecheck`、`npm test`、`npm run build:h5`；涉及小程序端时同时运行 `npm run build:weapp`。

## 免责声明

LNU Life 是非官方校园生活客户端，仅供学习交流使用，与趣智校园、胖乖生活及岭南师范学院无任何关联。使用本软件产生的账号风控、设备异常、费用争议等风险由使用者自行承担。请遵守平台服务条款与学校管理规定。

