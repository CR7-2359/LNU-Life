<p align="center">
  <img src="src/static/h5-assets/icons/icon-512.png" alt="LNU Life Logo" width="112" height="112" />
</p>

<div align="center">

# LNU Life · 岭师校园生活

---

**洗澡、洗衣，一个入口就够。**

面向岭南师范学院的**校园洗澡 + 洗衣一体化**非官方客户端：<br />
支持 **趣智校园 / e趣联** 洗澡、**胖乖生活** 自助洗衣，覆盖 **H5 / PWA、Android 客户端与微信小程序**，原生适配深色模式。

![version v0.1.4](https://img.shields.io/badge/version-v0.1.4-22c55e?style=flat-square) ![Android 7.0+](https://img.shields.io/badge/Android-7.0%2B-3ddc84?style=flat-square&logo=android&logoColor=white) ![Taro 4.3.3](https://img.shields.io/badge/Taro-4.3.3-2563eb?style=flat-square) ![React 18](https://img.shields.io/badge/React-18-61dafb?style=flat-square&logo=react&logoColor=black) ![TypeScript 5.1](https://img.shields.io/badge/TypeScript-5.1-3178c6?style=flat-square&logo=typescript&logoColor=white) ![PWA Dark Mode](https://img.shields.io/badge/PWA-Dark%20Mode-6366f1?style=flat-square) ![local only](https://img.shields.io/badge/backend-local%20only-475569?style=flat-square)

[![Download APK](https://img.shields.io/badge/DOWNLOAD%20APK-V0.1.4-22c55e?style=for-the-badge&logo=android&logoColor=white)](https://lnu-life.ddll.online/downloads/lnu-life.apk) [![Open Web](https://img.shields.io/badge/OPEN%20WEB-LNU--LIFE.DDLL.ONLINE-2563eb?style=for-the-badge&logo=googlechrome&logoColor=white)](https://lnu-life.ddll.online/)

<sub>Android 7.0+ · v0.1.4 · [直接下载 lnu-life.apk](https://lnu-life.ddll.online/downloads/lnu-life.apk) · [在线打开](https://lnu-life.ddll.online/) · [贡献指南](CONTRIBUTING.md)</sub>

</div>

<br />

## 界面预览

<div align="center">
  <table>
    <tr>
      <th align="center">洗澡（深色模式）</th>
      <th align="center">洗衣（深色模式）</th>
      <th align="center">我的</th>
    </tr>
    <tr>
      <td align="center">
        <img src="docs/screenshots/shower.jpg" alt="洗澡页面截图" width="250" />
      </td>
      <td align="center">
        <img src="docs/screenshots/laundry.jpg" alt="洗衣页面截图" width="250" />
      </td>
      <td align="center">
        <img src="docs/screenshots/mine.jpg" alt="我的页面截图" width="250" />
      </td>
    </tr>
  </table>
</div>

## 功能一览

| 模块 | 平台 | 主要功能 |
| --- | --- | --- |
| **洗澡** | 趣智校园 / e趣联 | 支持默认洗澡平台切换；验证码 / 密码 / Token 登录；常用热水器自动同步、扫码或手动添加；一键开阀、运行计时、自动恢复进行中订单、关阀与状态复核；余额、账单记录与「待对账」重查 |
| **洗衣** | 胖乖生活 | 短信验证码 / Token 登录；最近使用设备列表；扫码或粘贴二维码内容识别设备；套餐选择与 **余额支付 / 支付宝支付**；待支付订单查询、重试与撤销；洗衣订单（虚拟列表）与洗涤状态 / 剩余时间展示 |
| **我的** | — | 账号管理（独立登录、查看 / 复制 Token、退出登录）；添加到手机桌面（PWA 安装 / Android APK 下载）；Android 应用内检查更新；关于页面与免责声明 |

> **不包含**：饮水机、微信支付、蓝牙水表直连、MQTT 推送、后台常驻服务、iOS 原生安装包。

## 技术栈

- **跨端框架**：[Taro 4.3.3](https://docs.taro.zone/) + React 18 + TypeScript + Webpack 5
- **多端形态**：
  - **H5 / PWA**：可安装至手机桌面、standalone 启动、应用外壳离线缓存、`prefers-color-scheme` 原生深色模式
  - **Android 客户端**：轻量 WebView 外壳（`android/`），支持深色主题、相机权限、支付宝协议拦截与应用内自动更新
  - **微信小程序**（`weapp`）：适合开发工具 / 体验版自用（受第三方域名白名单限制，不支持正式上架）
- **无自建后端**：设备直连各平台接口，登录凭证仅保存在本机存储
- **其他组件**：`jsqr`（H5 相机扫码）、自研 `VirtualList`（虚拟列表）、纯 JS MD5 / SHA-256、`vitest` 单元测试

## 快速开始

环境要求：Node.js ≥ 18（仓库 `.npmrc` 已配置 npmmirror 源与 `legacy-peer-deps=true`）。

```bash
npm install
```

### 常用命令

```bash
npm run dev:h5        # 启动 H5 开发服务器
npm run build:h5      # 构建 H5 / PWA 产物到 dist/h5（含 manifest 与 sw.js）
npm run preview:h5    # 本地预览 dist/h5（默认 http://localhost:8787）
npm run build:android # 构建 Android Release APK 并同步到 H5 下载目录
npm run build:weapp   # 构建微信小程序产物到 dist/weapp
npm run typecheck     # TypeScript 类型检查
npm test              # 运行 vitest 单元测试
```

> 浏览器相机扫码与 PWA 安装需要 **HTTPS 或 localhost**；纯 HTTP 局域网环境请使用「手动输入设备号 / 二维码内容」。

### 部署与目录

- 线上地址：<https://lnu-life.ddll.online/>（推送至 `main` 后由 [GitHub Actions](.github/workflows/ci.yml) 自动校验、构建并部署 `dist/h5`）
- 部署与 PWA 现状说明见 [docs/deployment-status.md](docs/deployment-status.md)

```text
.github/workflows/ci.yml   # GitHub Actions CI/CD
android/                   # Android WebView 原生外壳（Gradle）
scripts/                   # APK 构建、Service Worker 生成与本地预览脚本
src/
  pages/                   # shower / laundry / mine / login / laundry-pay
  components/              # 公共 UI、骨架屏、虚拟列表、底部抽屉、扫码浮层
  services/                # qzxy / equ / qiekj / h5 / shared
  store/                   # 全局状态管理
  styles/                  # 设计令牌（含深色模式）与页面样式
  static/h5-assets/        # PWA manifest、图标、支付宝收银页与 APK 下载目录
tests/                     # vitest 单元测试
```

## 已知限制与免责声明

- **非官方项目**：LNU Life 仅供学习交流使用，与趣智校园、e趣联、胖乖生活及岭南师范学院无任何关联。所有设备控制、计费与支付均由对应平台完成，接口可能随时变更。
- **本地存储与风险**：登录凭证 / Token 以明文保存在本机存储中（等同账号凭证，切勿在公共设备登录或转发他人）；使用本软件产生的账号风控、挤号、设备异常或费用争议由使用者自行承担。
- **H5 限制**：页面切到后台或锁屏后定时器会被浏览器暂停，建议操作洗澡期间保持页面可见；PWA 离线仅缓存应用外壳，不缓存任何接口数据或凭证。
- **支付宝拉起**：仅在 H5 / Android 浏览器环境支持通过 `alipays://` 拉起支付宝收银台，微信小程序内无法拉起。

## 参与贡献

欢迎提交 Issue 与 Pull Request，提交前请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md) 并确保不包含任何真实手机号、学号、Token、设备号或服务器凭证。
