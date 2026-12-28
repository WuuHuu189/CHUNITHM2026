# CHUNITHM 2026 年度报告生成器

一个基于 [LXNS 官方 API](https://maimai.lxns.net/docs/api/chunithm) 的「CHUNITHM 2026 年度报告」Web 项目。用户可通过 OAuth 的 `read_player` 权限读取官方数据，或由服务端配置开发者 API 密钥后用好友码读取缓存成绩。报告支持交互浏览、完整纵向长图，以及按章节拆分的高清 PNG 导出。

> 本项目是非官方粉丝项目。所有真实报告只使用 LXNS 官方接口与官方资源域名；不爬取网页、不模拟登录、不绕过玩家授权。仓库没有配置任何真实用户凭据，因此真实 OAuth/开发者数据链路已完成实现与结构验证，但尚未在本机用真实账号做端到端验收。测试账号的实机验证列在「下一步计划」。

## 当前进度

- [x] 阅读并记录 LXNS CHUNITHM API、开发者指南、OAuth 指南；核对公开曲目接口的真实响应。
- [x] 实现 OAuth 2.0 授权码 + PKCE、state 校验、令牌加密保存、自动刷新与 refresh token 轮换。
- [x] 实现服务端开发者 API 回退；密钥只来自环境变量，不发送到浏览器。
- [x] 实现 SQLite 请求缓存、会话、OAuth state、入站限流、出站串行节流与 429 退避重试。
- [x] 实现错误分类：授权失败、权限不足、资源不存在、数据缺失、上游错误、请求限流、配置缺失。
- [x] 实现统一数据标准化与年度分析模块；年度指标、当前快照与逐曲历史扫描分开计算。
- [x] 按 `word.txt` 完成六段式改版：年度封面、我的 2026 与 Rating、成绩版图、年度高光、曲风与 BPM 偏好、年度曲目收藏。
- [x] 实现响应式桌面/手机 UI、ECharts SVG 图表、Framer Motion 动效、章节导航与重新获取。
- [x] 实现独立 A4 宽度长页报告与导出预览；实测 2×/3× 长页、2× 六章节 ZIP。
- [x] 实现明确带 `DEMO` 水印的合成演示模式，仅用于界面与导出验证。
- [x] 添加标准化与年度口径单元测试、无头浏览器烟测脚本。
- [x] 添加公开分享所需的多阶段 Dockerfile、Compose + Caddy 自动 HTTPS、持久化卷与生产预检。
- [ ] 将镜像部署到真实公网域名并在 LXNS 登记正式 OAuth 回调（需要你的服务器与 OAuth 应用）。
- [ ] 使用真实 LXNS OAuth 应用与真实开发者密钥完成一次授权的端到端验收（需要用户提供/配置凭据）。

## 功能

- **OAuth 优先**：默认申请 `read_player read_user_profile openid profile`，读取玩家、LXNS 用户资料、基本资料、完整当前最佳成绩、Rating 趋势、上传热力图与逐曲成绩历史。
- **开发者 API 回退**：输入好友码后读取 Best、Recent 50、简化成绩、趋势、热力图与逐曲历史；权限不足或接口缺失时仍可生成带明确缺口的报告。
- **真实口径**：自动把 `play_time`、`upload_time`、`last_played_time` 保存为不同字段；报告不会把上传数量称为游玩次数。
- **当前与年度分离**：年度使用热力图、年度 Rating 趋势与年度内逐曲历史；当前快照用于成绩版图、曲风、BPM、最佳单曲与收藏。
- **不编造未知项**：缺失热力图时年度上传为 `null`；不足两个趋势点时不计算年度 Rating 变化；未取得历史时不宣称新增理论值、AJ 或 FC。
- **合成演示模式**：复用真实 LXNS 公共曲目元数据与官方曲绘，但玩家、分数、Rating、趋势、热力图和历史全部由程序合成；页面每节及每张导出图都带 `DEMO · 合成演示数据`。
- **高清导出**：
  - A4 宽度纵向长页：2× 输出 `2480×4800`；3× 输出 `3720×7200`。
  - 按章节：6 张独立 PNG 自动打包为 ZIP。
  - 导出前可在弹窗中预览，导出节点不包含工具栏、章节导航或按钮。
- **隐私**：不引入分析 SDK，不向无关第三方上传玩家数据；浏览器只访问本机同源 `/api` 与 `/api/assets`。

## 技术架构

```text
React 18 + TypeScript + Vite
        │
        │ same-origin /api（浏览器没有 LXNS 密钥）
        ▼
Express（Node.js 22）
  ├─ ReportService
  │    ├─ OAuthService ── PKCE / refresh token ── LXNS OAuth
  │    ├─ collectors ─── LxnsClient / 节流 / 重试 ── LXNS API
  │    ├─ songCatalogService / assetService ── 官方曲目与资源
  │    └─ analytics ── 规范化年度分析与称号生成
  ├─ SQLite（node:sqlite）
  │    ├─ http_cache
  │    ├─ oauth_states
  │    └─ sessions（令牌 AES-256-GCM 加密）
  └─ 入站限流 / Helmet / 错误分类

浏览器导出：独立 ReportDocument + ECharts SVG + html-to-image
  ├─ A4 宽长页：1240×2400 独立版式，2×/3× 直接生成高清图片
  └─ 分章：逐节 PNG + JSZip
```

### 目录

```text
.
├─ shared/
│  ├─ report.ts              # 统一报告与标准成绩类型
│  └─ api.ts                 # 前端/后端 API 类型
├─ server/
│  ├─ config.ts              # .env 与运行配置
│  ├─ db.ts                  # SQLite 表与存取
│  ├─ errors.ts              # 分类错误
│  ├─ app.ts / index.ts      # Express 应用与启动
│  ├─ security/crypto.ts     # AES-GCM、哈希、随机 token、PKCE
│  ├─ services/
│  │  ├─ lxnsClient.ts       # 官方 API 客户端、缓存、重试
│  │  ├─ oauthService.ts     # OAuth 授权码、刷新、会话
│  │  ├─ rateLimiter.ts      # 入站限流、出站串行调度
│  │  ├─ songCatalogService.ts
│  │  ├─ assetService.ts     # 曲绘代理与内存 LRU
│  │  ├─ normalizer.ts       # 原始结构 → 标准结构
│  │  ├─ collectors.ts       # OAuth / 开发者 / 演示采集
│  │  ├─ analytics.ts        # 年度分析、称号、总结
│  │  ├─ reportService.ts    # 报告编排
│  ├─ types.ts               # 原始 API 松散字段类型
│  └─ utils/time.ts          # UTC → 报告时区
├─ src/
│  ├─ App.tsx
│  ├─ api.ts
│  ├─ components/
│  │  ├─ Landing.tsx
│  │  ├─ ReportView.tsx
│  │  ├─ WordReportDocument.tsx # 六段式、A4 无操作元素的纯报告
│  │  ├─ ExportModal.tsx     # 预览、A4 单页、分章 ZIP
│  │  └─ EChart.tsx          # ECharts SVG 渲染器
│  ├─ lib/format.ts
│  ├─ styles.css             # 全局与入口页
│  └─ report.css             # 报告、导出与响应式
├─ tests/
│  ├─ normalizer.test.ts
│  └─ analytics.test.ts
├─ scripts/smoke-ui.mjs
├─ scripts/preflight-production.mjs
├─ Dockerfile / docker-compose.yml
├─ deploy/Caddyfile
├─ .env.production.example
├─ .env.example
└─ README.md
```

## 快速启动

### 环境

- Node.js `>= 22.5.0`（使用 Node 内置 `node:sqlite`；当前 Node 会打印一条 ExperimentalWarning，不影响运行）。
- npm `>= 10`。
- 首次安装若系统 npm cache 不可写，可使用项目内缓存：

```powershell
npm.cmd install --cache .npm-cache
```

### 开发模式

```powershell
Copy-Item .env.example .env
npm.cmd run dev
```

- 前端：<http://localhost:5173>
- 后端：<http://127.0.0.1:8787>
- Vite 会把同源 `/api` 代理到后端，浏览器不会直连 LXNS。

### 生产模式

```powershell
npm.cmd run build
npm.cmd start
```

后端会同时托管 `dist/`，默认访问 <http://127.0.0.1:8787>。如果修改端口或域名，请同时调整 `PUBLIC_URL` 与已在 LXNS 登记的 OAuth 回调地址。

## 公开发布为可分享网站

公开部署后只有一个网址，不需要为每位访客手工注册本站账号：

1. 访客打开同一个网址。
2. 点击「前往 LXNS 授权」。
3. 在 LXNS 官方页面登录自己的账号并同意玩家数据、用户资料与基本资料权限。
4. 后端为这个浏览器创建独立、加密保存的会话。
5. 访客只看到自己授权的数据；换浏览器需要重新授权。

项目不会把一位用户的 OAuth 会话、成绩缓存或密钥提供给另一位用户。SQLite 只保存认证会话、短时缓存和服务端的授权 state，不建立公开用户主页，也没有“查看任意好友码”的开放入口。

### 上线前必须具备

- 一个公网域名，例如 `report.example.com`。
- 一台可以运行 Docker Compose 的服务器，或支持 Docker 与持久化磁盘的托管平台。
- 域名 DNS 能指向该服务器；服务器开放 HTTP 80 与 HTTPS 443。
- 在 LXNS 开发者面板创建的 OAuth 应用，权限为 `read_player read_user_profile openid profile`。
- OAuth 回调地址改为公网地址：

  ```text
  https://report.example.com/api/auth/oauth/callback
  ```

- 固定的 `SESSION_SECRET`、OAuth 客户端凭据与持久化的 `/app/data` 数据卷。

> 本地开发地址 `PUBLIC_URL=http://localhost:5173` 只能在自己的电脑上授权。任何其他人点击 `localhost` 打开的都是他们自己的电脑，所以公开分享必须部署到 HTTPS 域名。

### 方案一：VPS + Docker Compose + Caddy（自动 HTTPS）

仓库已经包含：

- `Dockerfile`：多阶段构建；后端同时托管构建后的前端。
- `docker-compose.yml`：`app` 服务 + `caddy` 反向代理 + 两个持久化卷。
- `deploy/Caddyfile`：自动申请/续期 HTTPS 证书与安全响应头。
- `.env.production.example`：生产环境模板。
- `scripts/preflight-production.mjs`：启动前检查 HTTPS 地址、OAuth 回调、scope、密钥长度与代理配置。

步骤：

1. 在域名服务商处添加 A/AAAA 记录，把 `report.example.com` 指向服务器公网 IP。
2. 在服务器安全组/防火墙开放 TCP 80 与 443。
3. 安装 Docker Engine 和 Docker Compose 插件。
4. 把项目文件上传到服务器，例如 `/opt/chunithm-annual-report`；不要上传本地 `node_modules`、`.env`、`data` 或测试导出文件。
5. 创建生产配置：

   ```powershell
   Copy-Item .env.production.example .env.production
   notepad .env.production
   ```

6. 在 `.env.production` 至少修改：

   ```dotenv
   APP_DOMAIN=report.example.com
   PUBLIC_URL=https://report.example.com
   OAUTH_REDIRECT_URI=https://report.example.com/api/auth/oauth/callback
   SESSION_SECRET=至少32字节随机长字符串
   OAUTH_CLIENT_ID=LXNS应用ID
   OAUTH_CLIENT_SECRET=机密客户端密钥，公共客户端可留空
   OAUTH_SCOPES=read_player read_user_profile openid profile
   TRUST_PROXY=true
   ```

   生产密钥可用以下命令生成：

   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

7. 在 LXNS 开发者面板把回调地址登记为完全相同的 `https://report.example.com/api/auth/oauth/callback`。
8. 构建并启动：

   ```powershell
   docker compose --env-file .env.production up -d --build
   ```

9. 查看状态：

   ```powershell
   docker compose --env-file .env.production ps
   docker compose --env-file .env.production logs -f app caddy
   ```

10. 打开 `https://report.example.com`。首次启动时 Caddy 会自动申请证书；应用启动前会执行生产预检，缺项会直接报错并阻止带病上线。
11. 用浏览器 A 授权一次，再用无痕窗口或浏览器 B 打开同一网址。两边应分别授权、分别显示自己的报告。

数据保存在 Docker 命名卷 `annual_report_data` 中（容器内路径 `/app/data/annual-report.sqlite`），重新构建镜像不会丢失。Caddy 的证书保存在 `caddy_data` 卷。更换 `SESSION_SECRET` 会使已有 OAuth 会话失效；更换后访客重新授权即可。

更新版本：

```powershell
docker compose --env-file .env.production up -d --build
```

### 方案二：托管容器平台

Render、Railway、Zeabur、Fly.io 等平台也可直接使用仓库根目录的 `Dockerfile`。以支持持久化磁盘的容器平台为例：

1. 把项目推送到你的私有或公开 Git 仓库。
2. 新建 Web Service，选择 Dockerfile 构建。
3. 公开端口设为 `8787`，健康检查路径设为 `/api/health`。
4. 添加持久化磁盘，挂载路径设为 `/app/data`；数据库路径为 `/app/data/annual-report.sqlite`。
5. 只运行 **1 个实例**。本项目用本地 SQLite 保存会话和缓存，不适合多副本水平扩容。
6. 设置环境变量：

   ```dotenv
   PUBLIC_URL=https://你的平台域名
   OAUTH_REDIRECT_URI=https://你的平台域名/api/auth/oauth/callback
   SESSION_SECRET=至少32字节随机字符串
   OAUTH_CLIENT_ID=LXNS应用ID
   OAUTH_CLIENT_SECRET=机密客户端密钥（有则填）
   OAUTH_SCOPES=read_player read_user_profile openid profile
   TRUST_PROXY=true
   REPORT_YEAR=2026
   REPORT_TIMEZONE=Asia/Shanghai
   ```

   平台若自定义了端口，把 `PORT` 设为平台要求的值。`HOST=0.0.0.0` 与 `NODE_ENV=production` 已由镜像设置。

7. 在 LXNS OAuth 应用登记平台域名对应的完整回调地址。
8. 部署完成后先访问 `/api/health`，确认 `oauthConfigured=true`，再打开首页授权。

托管平台通常会提供自动 HTTPS。容器内的预检要求 `PUBLIC_URL` 与 `OAUTH_REDIRECT_URI` 都是 HTTPS 且同源；如果平台给出的是临时预览域名，应先确认正式域名再登记 OAuth 回调。

### 公网上线检查清单

- [ ] `https://域名` 能打开且证书有效。
- [ ] `https://域名/api/health` 返回 `oauthConfigured=true`。
- [ ] LXNS 回调地址与 `OAUTH_REDIRECT_URI` 每个字符一致，没有多余斜杠。
- [ ] `OAUTH_SCOPES` 包含 `read_player`、`read_user_profile`、`openid`、`profile`，生产预检会逐项检查。
- [ ] `SESSION_SECRET` 固定且至少 32 字节。
- [ ] `/app/data` 已挂载持久化磁盘。
- [ ] 只运行一个应用实例。
- [ ] 反向代理后设置 `TRUST_PROXY=true`。
- [ ] 两个不同浏览器可分别授权并看到各自的数据。
- [ ] 退出授权后，再访问报告不会被旧会话读取。

### 常见上线问题

- **页面能打开，但授权后提示回调不匹配**：LXNS 登记值与 `.env.production` 的 `OAUTH_REDIRECT_URI` 不完全相同。协议、域名、端口和路径都必须一致。
- **授权后回跳到 localhost**：生产环境仍沿用开发值；把 `PUBLIC_URL`、`OAUTH_REDIRECT_URI` 和 LXNS 登记地址改为公网 HTTPS 域名。
- **所有人看起来像同一个 IP，限流异常**：反向代理后没有设置 `TRUST_PROXY=true`。
- **容器重启后需要重新登录**：`SESSION_SECRET` 未固定，或 `/app/data` 没有持久化。加密会话保存在数据库中，密钥也必须在多次重启间保持一致。
- **数据库写失败**：`/app/data` 没有写权限或未挂载持久卷。Docker 镜像以非 root 的 `app` 用户运行。
- **Caddy 没有签发证书**：检查 DNS 是否已经生效、80/443 是否开放，并查看 `caddy` 日志。

### 验证命令

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run check
```

浏览器烟测需要先启动生产服务（`npm.cmd start`），然后另开终端：

```powershell
npm.cmd run test:ui
```

脚本使用本机 Edge/Chrome，可通过 `BROWSER_EXE` 覆盖浏览器路径，通过 `BASE_URL` 覆盖站点地址。它会打开合成演示、检查 6 个章节并实际下载、校验一张 `2480×4800` 的 2× A4 宽度长页。

## API 配置

复制 `.env.example` 为 `.env`。`.env` 已被 `.gitignore` 忽略。

### OAuth（推荐）

1. 在 LXNS 开发者面板创建 OAuth 应用。
2. 申请 `read_player`、`read_user_profile`、`openid`、`profile` 权限。
3. 登记回调地址：
   - 开发：`http://localhost:8787/api/auth/oauth/callback`
   - 生产：同源部署时为 `https://你的域名/api/auth/oauth/callback`；Web 生产应使用 HTTPS。
4. 在 `.env` 设置：

```dotenv
OAUTH_CLIENT_ID=你的应用ID
# 机密客户端才填写；公共客户端可留空并使用 PKCE
OAUTH_CLIENT_SECRET=
OAUTH_REDIRECT_URI=http://localhost:8787/api/auth/oauth/callback
OAUTH_SCOPES=read_player read_user_profile openid profile
PUBLIC_URL=http://localhost:5173
SESSION_SECRET=至少32字节随机字符串
```

`SESSION_SECRET` 可用下面的命令生成：

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

OAuth 流程：

1. `/api/auth/oauth/start` 生成随机 `state` 与 PKCE `code_verifier`，把短时 state 存入 SQLite。
2. 跳转 `https://maimai.lxns.net/oauth/authorize`，携带 `S256 code_challenge`。
3. 回调校验 state 后向 `/api/v0/oauth/token` 提交授权码与 verifier。
4. 浏览器只得到 `HttpOnly`、`SameSite=Lax` 的随机会话 cookie；cookie 仅以 SHA-256 哈希索引 SQLite。
5. access token 与 refresh token 以 AES-256-GCM 加密后保存。access token 过期前自动刷新；refresh token 每 30 天有效并在刷新时轮换。

未配置 `OAUTH_CLIENT_ID` 时，入口页会明确显示待配置，不会暴露任何假授权按钮。

### 开发者 API 回退

```dotenv
LXNS_DEVELOPER_API_KEY=你的开发者API密钥
```

入口页随后允许输入 8–18 位纯数字好友码。请求头按官方文档使用原始开发者密钥：

```http
Authorization: 你的开发者密钥
```

开发者密钥永远不会出现在 Vite 环境变量、前端响应或导出数据中。

### 完整环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `HOST` / `PORT` | `127.0.0.1` / `8787` | 后端监听地址 |
| `TRUST_PROXY` | `false` | 仅在单层可信反向代理后设为 `true`，让限流使用代理转发的真实客户端 IP |
| `PUBLIC_URL` | `http://localhost:5173` | OAuth 回调完成后回到的前端地址 |
| `REPORT_YEAR` | `2026` | 报告年度 |
| `REPORT_TIMEZONE` | `Asia/Shanghai` | 把 UTC API 时间归入报告日期/年度时使用的时区 |
| `DATABASE_PATH` | `./data/annual-report.sqlite` | 本地 SQLite |
| `SESSION_SECRET` | 启动时临时随机生成 | 令牌加密密钥；生产必须显式设置 |
| `LXNS_BASE_URL` | `https://maimai.lxns.net/api/v0` | 官方 API 基础 URL |
| `LXNS_ASSETS_BASE_URL` | `https://assets2.lxns.net/chunithm` | 官方资源基础 URL |
| `LXNS_DEVELOPER_API_KEY` | 空 | 开发者 API 密钥 |
| `OAUTH_CLIENT_ID` / `OAUTH_CLIENT_SECRET` | 空 | OAuth 客户端 |
| `OAUTH_REDIRECT_URI` | `http://localhost:8787/api/auth/oauth/callback` | 必须与 LXNS 登记值完全一致 |
| `OAUTH_SCOPES` | `read_player read_user_profile openid profile` | 空格分隔 scope |
| `TREND_VERSIONS` | `24000` | Rating 趋势版本，可逗号分隔；报告只保留年度内的日期 |
| `HISTORY_FULL_SCAN` | `true` | 扫描今年实际游玩过的全部谱面历史，用于最大跳分与年度曲目统计 |
| `HISTORY_SAMPLE_SIZE` | `16` | 关闭完整扫描时的候选采样数量，范围 0–64 |
| `CACHE_TTL_*` | 180–86400 秒 | 玩家、成绩、历史、曲目等缓存 |
| `LXNS_MIN_REQUEST_INTERVAL_MS` | `225` | 出站请求最小间隔 |

## 官方 API 调研记录（2026-12-28）

官方文档：

- CHUNITHM API：<https://maimai.lxns.net/docs/api/chunithm>
- 开发者指南：<https://maimai.lxns.net/docs/developer-guide>
- OAuth 指南：<https://maimai.lxns.net/docs/oauth-guide>
- OAuth API：<https://maimai.lxns.net/docs/api/oauth>

### 鉴权与公共响应

- 基础 URL：`https://maimai.lxns.net/api/v0/`。
- 开发者 API：`Authorization: <developer api key>`。
- OAuth API：`Authorization: Bearer <access_token>`，申请 `read_player`。
- 个人 API 使用 `X-User-Token`，本项目不接收也不保存用户的个人 API 密钥。
- 受保护接口返回 `{ success, code, message?, data? }`；公共曲目接口成功时直接返回 `{ songs, genres, versions }`。
- 所有 API 时间均为 UTC。
- 官方限制：每 IP 每秒最多 5 次、允许 20 次突发；超限返回 `429`，客户端应退避。本项目串行间隔 225ms，并对 429 最多退避重试 3 次。
- 常见错误：400 参数错误、401 鉴权失败、403 玩家第三方权限关闭、404 不存在、429 限流、5xx 上游错误。

### 已验证的真实接口

实际调用了公开接口：

```http
GET https://maimai.lxns.net/api/v0/chunithm/song/list
```

调研时响应包含 1484 首当前曲目、7 个分类、21 个版本；每首曲目包含曲名、艺术家、分类、BPM、版本、上线日期与各难度信息。曲绘实测可从 `https://assets2.lxns.net/chunithm/jacket/{song_id}.png` 读取。

未带令牌调用 `/api/v0/user/chunithm/player` 返回 HTTP 401 与标准错误外层，验证了鉴权和响应结构。

### 开发者 API

本项目使用或保留以下官方端点：

- `GET /chunithm/player/{friend_code}`：玩家信息，权限 `allow_third_party_fetch_player`。
- `GET /chunithm/player/{friend_code}/bests`：旧 Best 30、Selection 10 与 2026 起 Best 20 的评分构成，权限 `allow_third_party_fetch_scores`。
- `GET /chunithm/player/{friend_code}/recents`：Recent 50，按 `play_time` 排序，权限 `allow_third_party_fetch_scores`。
- `GET /chunithm/player/{friend_code}/scores`：简化的缓存成绩，权限 `allow_third_party_fetch_scores`。
- `GET /chunithm/player/{friend_code}/heatmap`：日期 → 上传成绩数量，权限 `allow_third_party_fetch_history`。
- `GET /chunithm/player/{friend_code}/trend?version=`：Rating 趋势，权限 `allow_third_party_fetch_history`。
- `GET /chunithm/player/{friend_code}/score/history?song_id=&level_index=`：逐曲上传历史，权限需同时包含历史与成绩读取。
- `GET /chunithm/song/list`：公共曲目、分类与版本。
- `GET /chunithm/player/{friend_code}/{collection_type}/{collection_id}`：玩家收藏品进度（当前版本保留能力，报告暂未强依赖）。

开发者 API 不提供 OAuth 级别的完整成绩库。因此开发者模式被标记为 `isPartial=true`，并明确说明评分构成、Recent 与简化成绩是可用子集。

### OAuth 用户侧端点

OAuth token 使用 Bearer 访问官方用户接口。前端路由代码公开调用的 CHUNITHM 用户端点与本项目对应如下：

- `GET /user/chunithm/player`
- `GET /user/chunithm/player/scores`
- `GET /user/chunithm/player/bests`
- `GET /user/chunithm/player/heatmap`
- `GET /user/chunithm/player/trend?version=`
- `GET /user/chunithm/player/score/history?song_id=&level_index=`

由于本机没有 OAuth 客户端与真实账号，以上 Bearer 端点的实际玩家数据形状未做实机响应验收；客户端对包裹层、可选字段与缺失子集采用容错处理，失败会在报告末「本次获取提示」显示。

### 重要语义与枚举

- `Score.play_time`：实际游玩时间，可能为空，精确到分钟。
- `Score.upload_time`：成绩被同步/上传到查询器的时间。
- `Score.last_played_time`：成绩列表/最佳成绩中的最后游玩时间。
- 因此上传记录不是游玩次数；当前最佳快照也不等于年初快照。
- 难度：0 BASIC、1 ADVANCED、2 EXPERT、3 MASTER、4 ULTIMA、5 WORLD'S END。
- CLEAR：`catastrophy`、`absolute`、`brave`、`hard`、`clear`、`failed`。
- FULL COMBO：`alljusticecritical`（AJC）、`alljustice`（AJ）、`fullcombo`（FC）。
- FULL CHAIN：`fullchain` 为铂、`fullchain2` 为金。
- WORLD'S END 曲绘使用对应难度的 `origin_id`。
- Rating 趋势文档默认 `version=24000`；`TREND_VERSIONS` 允许请求多个版本并按日期合并。

### 关于官方内置年度总结

调研时官方前端的年度总结路由目前只接受 2024、2025，并说明其统计范围为自然年、以成绩 `upload_time` 而非实际 `play_time` 为准。2026 尚未开放，因此本项目没有依赖该端点，而是自行读取原始官方数据并用公开口径计算。

## 统一数据结构

前端完全不读取 LXNS 原始字段；`normalizer.ts` 把它们转为 `shared/report.ts` 中的结构：

- `PlayerProfile`：名称、等级、当前 Rating、领域颜色、好友码、CLASS 勋章、突破数、OVER POWER、总游玩次数原值等。
- `ScoreRecord`：曲目/谱面元数据、分数、单曲 Rating、OVER POWER、CLEAR、FULL COMBO、FULL CHAIN、评级、`playTime`、`uploadTime`、`lastPlayedTime`、各本地日期与同源曲绘地址。
- `RatingPoint`：日期、总 Rating、Best/Selection/Recent/New Bests 分量与版本。
- `HeatmapDay`：本地日期键与上传数量。
- `ScoreHistory`：单曲单难度的标准成绩列表，按 `upload_time` 排序。
- `RawReportInput`：采集层交给分析层的唯一输入。
- `ReportData`：分析后的 `annual`、`snapshot`、`distributions`、`highlights`、`habits`、`styleProfile`、`collection`、`epithet` 与 `dataQuality`。

所有非空数字在进入分析前都会检查有限性；未知标签保留“未分类/未知艺术家”，不会用看似真实的默认值遮盖缺失。

## 数据分析口径

### 1. 年度指标（有明确时间过滤）

**年度上传热力图**

- 只保留报告年度日期键，并过滤 `count=0`。
- `uploadRecordCount` 是当年每日热力图数量之和，语义为“成绩上传记录数”，不是游玩次数。
- `activeUploadDays` 为有上传的日期数。
- `activeUploadMonths` 为有上传的月份数（1–12）。
- `peakUploadDay` 为单日最多上传日期；并列时保留较早日期。
- `longestUploadStreak` 为连续自然日最长上传区间。
- 月度图保留 12 个月；热力图接口缺失时这些指标全部为 `null`，不用 0 冒充。

**年度 Rating 变化**

- 只保留报告年度内的趋势日期并排序。
- 至少有两个点才计算 `start/end/delta/peak/trough`。
- 首尾日期是接口实际给出的最早/最晚日期，不保证恰好是 1 月 1 日与 12 月 31 日。
- 没有趋势点时保留缺省；不会用当前 Rating 反推“年初 Rating”。

**逐曲成绩历史**

- `HISTORY_FULL_SCAN=true` 时，筛选今年实际游玩过的当前谱面，逐首请求 `score/history`；首次扫描受 LXNS 每秒 5 次限制约需 1–2 分钟。
- 历史请求按 LXNS 账号 `issuer + subject` 隔离缓存，缓存 24 小时；同一账号重新 OAuth 授权后仍可复用。
- 按上传/游玩时间排列相邻记录，前一条分数必须大于 0，后一条在今年且更高，才计算一次提升。
- 所有相邻记录中分数差最大的一条作为封面下方的“单曲最大跳分”，显示原分数、新分数、增加分值与日期。
- 同一首歌在今年的 `play_time` 记录数用于年度游玩次数统计。
- 把所有今年 `play_time` 按时间合并成一条游玩历史；相邻两条属于同一首歌时才记为一次“连续游玩”，再按歌曲统计相邻对数，不按自然日计算。
- 曲目收藏区提供完整曲目搜索；选定“今年最喜欢的乐曲”后显示当前分数、单曲 Rating、等级与今年记录次数，并按浏览器与玩家保存在本机。

### 2. 当前成绩快照（不伪装为年度事实）

- 当前 Rating、等级、OVER POWER、CLASS 勋章直接来自获取时玩家档案。
- 可计分记录数、曲目数、平均分、SSS+ 数/比例、理论值数、AJC/AJ/FC/FULL CHAIN 数来自当前最佳成绩。
- 定数区间、评级、曲风、BPM 分布来自当前快照与公共曲目元数据；难度分布已按要求删除。
- 最高分、最高单曲 Rating、最高单曲 OVER POWER 均为当前快照排序。
- “优势定数区间”取样本数至少达到已知定数成绩 8% 且最少 2 条、平均分最高的区间；不足时使用现有最大样本并保留证据说明。它是当前快照表现，不是能力测评。
- 曲目收藏按单曲 Rating、分数、定数综合质量排序，同曲去重并优先覆盖不同曲风；不伪称“最常玩曲目”。

### 3. 最近曲目

- 开发者 API 有 Recent 50 时，严格按 `play_time` 排序并标注 `play_time`。
- OAuth 使用者若没有 Recent 50 流水，则按当前成绩的 `last_played_time`（或简化成绩时间）排序，界面明确写明这不代表完整近期游玩序列。
- 不把 `upload_time` 当作最近游玩时间排序。

### 4. 年度高光、曲目收藏与显示口径

- `word.txt` 已删除“年度称号”和“年度总结与口径”两个展示章节；旧的提升榜与里程碑列表也不再显示。
- 最高分保留；理论值达到 2 首及以上时改为“你在 A、B……等 x 首曲目中取得了理论值”，并轮播对应曲绘。
- 年度高光保留最高单曲 Rating，单曲 OVER POWER 改为“单曲最大跳分”。
- 当前分表同时读取官方 `bests`（B30）与 `new_bests`（N20）；网页显示全部 50 首，导出长页用左右两列显示 B30、N20 各前 10 首。B30 与 N20 使用一致的曲绘、曲名、完整分数和 Rating 排版。导出除封面保持原字号外，其余文字整体提升到约 2 倍，并压缩空闲区域。
- 封面保留玩家名、装备称号、Rating、等级、OVER POWER 与年度上传记录，不显示好友码 ID。
- 删除难度分布图及难度占比说明，把空间留给定数区间、评级分布、FC/AJ/AJC 与分表。
- 定数区间改为：13及以下、13+、14、14+、15、15+。
- 评级分布改为：AAA及以下、S、S+、SS、SS+、SSS、SSS+；FC、AJ、AJC 独立计数。
- 页面上不展示免责声明式长段落；合成演示仍在页面及导出图片上保留明确 DEMO 水印。
- 年度曲目次数来自今年逐曲历史记录数；它不是街机逐次游玩日志，因此不将其解释为实际游玩时长或全年总游玩次数。

## 本项目后端接口

全部 API 同源、`Cache-Control: no-store`（资源代理除外）。

| 方法与路径 | 说明 |
|---|---|
| `GET /api/health` | 配置能力、年度、时区；不返回任何密钥 |
| `GET /api/auth/session` | 当前是否有 OAuth 会话、scope、过期时间；不返回令牌 |
| `GET /api/auth/oauth/start` | 生成 state/PKCE 并 302 到 LXNS |
| `GET /api/auth/oauth/callback` | 校验 state、换令牌、加密保存、设置 HttpOnly cookie |
| `POST /api/auth/logout` | 删除本地会话并清除 cookie |
| `GET /api/report?source=oauth\|developer\|demo&friendCode=` | 获取规范化和分析后的报告 |
| `POST /api/report/refresh` | 绕过读取缓存，重新请求并更新报告 |
| `GET /api/report/demo?refresh=1` | 明确标记的合成演示报告 |
| `GET /api/assets/{kind}/{id}` | 代理官方曲绘/角色/称号等，限制类型与数字 ID |

错误统一为：

```json
{
  "success": false,
  "error": {
    "code": "PERMISSION_DENIED",
    "category": "permission",
    "message": "玩家未允许第三方读取成绩。"
  }
}
```

类别包括 `validation`、`authorization`、`permission`、`not_found`、`data_missing`、`rate_limit`、`configuration`、`upstream`、`internal`。

## 缓存、限流与安全

- SQLite 表：
  - `http_cache(cache_key, value, expires_at, created_at)`：缓存键包含请求 URL 与认证范围；OAuth 会话之间不共享私有响应，开发者范围以密钥哈希隔离。
  - `oauth_states`：state、verifier、redirect URI、10 分钟过期；回调消费后立即删除。
  - `sessions`：cookie token 的 SHA-256、AES-GCM 加密的 access/refresh token、scope、expires。
- 公共曲目允许在请求失败时使用过期缓存（stale-if-error）；私有玩家数据默认不返回过期缓存。
- 官方资源在内存中 LRU 缓存 128 项，单个响应上限 8MB；曲绘 404 时生成不含用户信息的本地占位 SVG。
- 出站请求全部经过同一个 `RequestScheduler`，默认间隔 225ms，低于每秒 5 次。
- 入站限制：通用 180 次/分钟/IP，报告 40 次/分钟/IP，授权 20 次/10 分钟/IP。
- Helmet 生产 CSP 仅允许同源脚本、连接与资源，`img-src` 额外允许 `data:`/`blob:` 供导出预览。
- 默认不启用 CORS；本项目应同源部署。若前后端分离到不同域，需要重新评估 cookie 与 CSP。
- 不记录 access token、refresh token 或开发者密钥到日志。
- 生产应配置 HTTPS、固定 `SESSION_SECRET`、持久化数据库目录并限制文件权限。

## 图片导出实现

### 独立报告组件

`ReportDocument` 只渲染报告章节；浏览器中的工具栏、侧边导航、浮动按钮和弹窗控件都在组件之外。导出模式不启用入场动画，ECharts 使用 SVG 渲染器并关闭动画。

### 预览

打开导出弹窗后自动生成：

- A4 宽长页模式：整份报告的 0.72× 缩略预览。
- 分章模式：当前选中章节的 0.95× 预览；可切换 6 个章节。

### A4 宽度高清长页

导出舞台为 `1240×2400` 的纵向长页，宽度保持 A4，增加高度并压缩空白，把字号整体提升到约 2 倍：

1. 第一行：年度封面。
2. 第二行：我的 2026、上传热力图与 Rating 曲线。
3. 第三行：成绩版图与曲风/BPM 偏好。
4. 第四行：年度高光、理论值、最大跳分与 B30+N20 精简分表。
5. 第五行：年度曲目收藏三张卡片。

本机 Edge 无头实测：

- 2× 长页：`2480 × 4800`。
- 3× 长页：`3720 × 7200`。
- 长页包含全部六段与 DEMO 水印，不含网页工具栏、章节导航或导出按钮。

### 分章导出

- 每个 `[data-export-section]` 单独以 2×/3× 渲染。
- 6 张 PNG 加入 `JSZip`，最终下载 ZIP。
- 实测 ZIP 包含：年度封面、我的 2026 与 Rating、我的成绩版图、我的音游习惯、年度高光、年度曲目收藏。

### 字体与资源

- 项目打包 `Noto Sans SC Variable` 与 `Space Grotesk Variable`，避免依赖第三方字体 CDN。
- 导出时等待 `document.fonts.ready`、同源图片加载/解码与两帧布局稳定。
- `html-to-image` 跳过重新嵌入整套中文字体分片，使用当前浏览器已经加载的字形与系统回退；在 Edge 实测中文、数字、日文曲名与 ECharts SVG 均正常。
- 所有曲绘经后端同源代理，避免跨域 canvas 污染和导出时图片缺失。

## 已验证结果

### 自动测试

```text
Test Files  3 passed (3)
Tests       15 passed (15)
```

覆盖：

- `play_time` / `upload_time` / `last_played_time` 分离；
- 简化成绩与完整成绩合并；
- 定数解析、无效热力图日期过滤；
- 年度上传与当前快照分离；
- 缺失年度数据保持 `null`；
- 年度前基线与年度内首次基线；
- 历史提升与 THEORY/AJC/RATING 里程碑；
- Recent 50 按 `play_time` 排序；
- 演示标记、称号与结论可追溯；
- AES-256-GCM 加解密与篡改检测；
- PKCE S256 标准测试向量；
- 入站固定窗口限流。
- 新定数/评级分组、理论值、FC/AJ/AJC；
- 单次最大跳分过滤 0 分基线；
- 年度游玩次数、相邻同曲连玩与 B30/N20 透传。

### 真实公开 API

- 公共曲目列表成功返回 1484 首、7 分类、21 版本。
- 官方曲绘代理成功返回 `image/png`（例如 60KB 的有效 PNG）。
- 未授权玩家接口返回 401。

### 浏览器与导出

- 无头 Edge 1440×1000：入口页、六段式报告无控制台错误。
- 手机 390×844：入口页和报告页 `scrollWidth == innerWidth`，无横向溢出。
- 合成演示与真实 OAuth 数据均成功渲染；真实数据验证了装备称号、总等级 147、B30 30 首、N20 20 首、理论值、最大跳分、曲目次数与相邻同曲连玩。
- A4 宽度 2× 长页实际输出 `2480×4800`；3× 输出 `3720×7200`。
- 分章 2× ZIP 实际下载成功，包含 6 个有效 PNG 文件。
- 首次完整历史扫描 561 首耗时约 132 秒；按 LXNS `issuer + subject` 写入 24 小时缓存后，再次打开约 4 秒。

## 已知问题与限制

1. **真实 OAuth 已验证，开发者 API 未实机验证**：本机已用真实 OAuth 会话完成页面与 PNG 验收；当前 `.env` 未配置开发者 API key。
2. **OAuth 应用登记**：必须在 LXNS 开发者面板创建应用并登记精确回调地址；本地默认地址是 HTTP localhost，生产 Web 应使用 HTTPS。
3. **开发者数据不完整**：开发者 API 没有 OAuth 的完整成绩集，报告会标注为部分数据；年度逐曲变化依赖额外历史请求。
4. **趋势版本范围**：Rating 趋势接口按版本存储；`TREND_VERSIONS=24000` 是当前默认。若 LXNS 年度跨多个 major version，应配置多个值并在真实账号上确认覆盖。
5. **年初快照不可得**：趋势首点与历史样本不是官方 2026-01-01 快照；项目只按可见记录表述。
6. **首次历史扫描耗时**：完整扫描今年实际游玩谱面需要逐首请求；561 首在 225ms 调度下约 132 秒。结果缓存 24 小时，同一 LXNS 账号重新授权后继续复用。
7. **官方年度总结尚未覆盖 2026**：调研时官方前端只接受 2024、2025；本项目自研 2026 口径，未来官方开放后可作为交叉校验。
8. **SQLite 为 Node 实验 API**：Node 22 会打印 ExperimentalWarning；若未来移除/变更，可换成 better-sqlite3 或 libSQL，数据访问已集中在 `server/db.ts`。
9. **A4 宽度长页**：`1240×2400` 版式经过逐区测量，六段 `scrollHeight` 均未超过固定区域；导出分表显示各前 10 首，B30 与 N20 均保留曲绘、曲名、分数与 Rating，网页仍保留完整 50 首。
10. **前端包体积**：ECharts 与中文字体分片使主 JS/CSS 较大；本地年度报告可接受，若公网分发可进一步路由懒加载 ECharts、JSZip 与字体子集。
11. **收藏品进度**：官方提供 trophy/character/plate/icon 进度接口，本报告主要使用玩家信息与成绩；完整收藏品成就馆尚未接入。
12. **年度曲目次数口径**：LXNS 没有开放 2026 街机逐次游玩日志；目前“游玩次数/相邻连玩”由今年带 `play_time` 的逐曲成绩历史计算，不包含没有产生成绩记录的同分重复游玩。

## 下一步计划

1. 配置真实 OAuth 应用，用测试账号验证：
   - `/user/chunithm/player`、`scores`、`bests`、`trend`、`heatmap`、`score/history` 的真实字段与空值；
   - refresh token 轮换、撤销后处理、403/429 行为；
   - 与官方页面交叉核对玩家 Rating、Best 构成、趋势和热力图。
2. 用真实开发者 API 密钥验证好友码模式各子集与权限关闭场景。
3. 若 LXNS 发布稳定的 2026 年度汇总/完整历史接口，增加口径对照页，并保持 upload/play 时间分离。
4. 增加 E2E API 测试（mock LXNS server）覆盖 OAuth 回调、缓存隔离、429 重试、权限错误。
5. 评估收藏品成就馆、当前称号图片、角色/名牌资源与公开分享静态图。
6. 优化前端代码分包、图片响应与字体按需加载；生产部署增加 HTTPS、反向代理、备份与监控。

## 许可与免责声明

- LXNS、CHUNITHM、SEGA 及相关名称、曲目与图片的权利归各自权利人所有。
- 本项目仅作个人年度回顾与技术学习用途。
- 演示模式从官方曲目接口读取真实曲目名称、定数、分类与曲绘作为版式素材，但玩家与所有统计数值均为合成，不得当作真实成绩传播。
