<div align="center">

# ☁️ cloud-blog · 云岫的博客

**一个「前台 + 后台」双应用的 Monorepo** — 用 Astro 🌠 做站点，用 Payload CMS 💼 管内容。

![Astro](https://img.shields.io/badge/Astro-7.4-orange?logo=astro&logoColor=ff5d01)
![Payload](https://img.shields.io/badge/Payload-3.91-gray?logo=payload&logoColor=ffffff)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue?logo=typescript&logoColor=white)
![License](https://img.shields.io/badge/License-GPL--3.0-blue?logo=gnu&logoColor=white)

**✨ 一条命令搞定发布 ✨**

</div>

---

## 🌱 项目来源与致谢

> [!IMPORTANT]
> 本项目**不是从零开始写的**。前台基底来自开源项目，视觉设计复刻/参考了两个个人博客，并在此之上做了大量重构与升级。
> 代码与素材的来龙去脉如下，请一并遵守其许可。

| 🙏 来源                                                                                          | 关系                         | 具体用了什么                                                                                                                                                                                                                                                                  | 许可                       |
| ------------------------------------------------------------------------------------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| [**clay-blog**](https://github.com/laogou717/clay-blog)（神烦老狗）                              | **前台基底（照搬 + 重构）**  | `apps/blog` 最初的 Astro 骨架、组件与样式源自它；后来内容全部改由 Payload 提供、加入实时同步、重做页面与版式，已非原样                                                                                                                                                   | MIT ✅                     |
| [**blog.liushen.fun**](https://blog.liushen.fun/)（Fuse 设计系统）                               | **设计复刻（样式 + 页面结构）** | `apps/blog/public/fuse/` 下的 CSS 与字体是**复刻/本地化**自该站的 Fuse 设计系统（含字体、去 scope 补丁、深色主题、卡片、标签墙、友链墙、页脚等）；首页 Hero、分类页、标签墙、文章页、友链页的版式对齐该站。版权归原作者所有，项目内仅作个人博客学习使用                 | 原站未声明开源许可，见下方说明 |
| [**liuyuyang.net**](https://liuyuyang.net/) / [**ThriveX-Blog**](https://github.com/LiuYuYang01/ThriveX-Blog)（LiuYuYang01） | **版式与交互参考 + 一张素材** | 后台卡片式外壳、两级缩进导航、标签页记忆、数据概览页、更新日志页（贡献热力图）、`no-scrollbar` 等**参考其设计后自行实现**（未复制其源代码）；另有一张静态素材——页脚动物插画 `apps/blog/public/images/footer-animals.png` 与其 `Footer/images/animals.webp` 为同一文件 | GPL-3.0 ⚠️                 |

- `apps/cms`（Payload CMS 后台）为本项目自行编写，基于 Payload 官方脚手架模板。
- 因为包含了 ThriveX 的 GPL-3.0 素材（页脚插画），**本仓库整体按 GPL-3.0 发布**，而不是前台基底原本的 MIT。
- 关于 `blog.liushen.fun`：该站未在页面声明开源许可，本项目只复刻了其**视觉风格与静态样式**用于个人博客，未复制其业务逻辑或服务端代码；若原作者认为不妥，可联系移除相关资源。
- 完整的第三方来源、署名与许可全文见 **[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)**。

---

## 🚀 在参考项目之上做了哪些修改与升级

> 这一节说明「本项目相比上面三个来源，到底改了什么、升级了什么」。

### 1️⃣ 内容架构：从本地 Markdown → Payload CMS 唯一数据源

- clay-blog 原本以本地 Markdown / JSON 为内容源；本项目新增 `apps/cms`（Payload CMS 3 + Next.js 16），把**文章、随笔、项目、分类、标签、媒体、用户、站点设置、导航**全部收进后台，前台不再维护本地内容文件。
- 提供一次性迁移脚本 `apps/cms/src/scripts/import-markdown.ts`，把历史 Markdown 导入后台；日常维护全在后台完成。
- 新增 Waline 评论系统（自写 `waline-server.ts`，直连 Supabase，含点踩字段迁移与反垃圾）。

### 2️⃣ 实时性：后台改了，前台立即生效（无需重新部署）

- **首屏不闪旧内容**：`apps/cms` 的 catch-all 路由在返回 HTML 前，用 `blog-render` 按后台最新数据渲染区块并**直接注入静态外壳**。
- **页面打开后继续同步**：SSE `/api/blog-sync/stream` + 30s 轮询兜底，版本指纹（`count + max updatedAt + mutationSeq`）驱动增量更新，只替换带 `data-sync-block` 锚点的区块。
- **静态外壳与模板兜底**：HTML 单独放 `apps/cms/public/__blog/`（避免被静态托管绕过注入）；新增文章在静态产物里还没有 HTML 时，按「同形模板外壳」即时渲染，不会 404。
- **网站图标运行时生效（本次重点）**：新增 `/api/site-icon/[variant]` 端点，按最新后台 `siteIcon` 实时生成 64×64 favicon、180×180 apple-touch-icon 与 80/320/400px WebP 头像。URL 带图标指纹，后台换图后浏览器与 CDN 立刻取新图；服务端注入 + 客户端 `applyRuntime` 同时更新 favicon、Hero/页脚/关于/友链头像，**不再需要重新部署**。
- **站点设置实时同步**：站点名称、作者、简介、站点网址、ICP、页脚文案、关于页头部、友链「我的博客信息」面板、时间线/隐私页作者名与域名，全部接入同步链路。

### 3️⃣ 前台页面与视觉升级

- 在 Fuse 设计系统复刻基础上重做首页：终端徽章 + 头像 + 作者社交行，新增站点运行时间、访客问候卡、流量卡、网站信息卡。
- 文章页：补齐**阅读时长 / 字数 / PV**，右侧栏卡片毛玻璃、目录当前章节高亮、回到顶部**阅读进度环**、相邻文章导航（单篇时显示空态占位卡）、相关文章推荐。
- 归档 / 分类 / 标签墙：统一改成首页同款 `post-preview-card` 列表，放大字号、去掉切换器与返回按钮；标签墙配色按散列错开、避免相邻同色。
- 友链页：卡片墙「一卡一色」、活跃信号图标、申请友链面板、我的博客信息（逐行复制）。
- **删除统计页**并清理导航、索引、sitemap、渲染层等全部引用；新增 `addlink` / `comment` / `fcircle` / `rewards` / `subscribe` / `timeline` / `privacy` / `categories/index` 等页面。
- 修正页脚品牌名误用作者名的问题，统一站点名口径。

### 4️⃣ 后台管理升级

- 卡片化后台外壳、两级缩进导航、标签页记忆（localStorage）、自定义仪表盘、更新日志页（GitHub 贡献热力图）——**参考 ThriveX-Admin 设计后自行实现**。
- **导航管理**：从硬编码改为后台结构化配置（`navItems`：一级/二级、分组容器、站内页/外链、排序、可见性），配套新增弹窗式层级编辑器。
- **账号设置合并进站点设置**：移除独立的账号视图，站点设置页内提供账号信息修改与改密。
- 新增 AI 写作能力与 AI 模型管理页（弹窗拉取账号可用模型、多选切换）。
- 飞书扫码登录、登录页品牌注入、密码显隐、提交过渡态；媒体上传在前端 canvas 压缩到 4.5MB 以内，绕开 EdgeOne 网关 6MB 请求体上限。

### 5️⃣ 性能优化

- **HTML 构建期静态化**：`build:all` 把 13 个页面写成真正静态文件，CDN 直出（Cache Hit + br），不再每次进云函数。
- **Supabase 图片变换**：文章封面走 `/storage/v1/render/image/public/...?format=webp`，实测同等画质体积 −90%。
- **图标瘦身**：favicon 由 2.4MB 原图压到约 4.8KB，头像按用途生成 2.7~32KB WebP，且带原图短期缓存（多尺寸共享一次下载）。
- 页脚装饰图转 WebP（−85%）；HTML 恒发 br 交给平台重编码。

### 6️⃣ 工程质量与安全

- **五道质量门禁**：`typecheck`（两端）、`lint`、`test`（node:test 单测）、`verify-html-inject`（53 条断言）、`verify-csp-sync`、`verify-render-parity`（42 个页面用例逐字比对）全部进 CI 与构建链。
- 渲染层拆分为 16 个按页面组织的模块，用基线脚本守住「重构不改输出」。
- CSP Report-Only 双处下发 + 一致性校验；Markdown 净化白名单（服务端 rehype-sanitize + 客户端兜底）；访问控制、密钥与飞书加固；图标端点做 SSRF 防护（拒绝内网地址、限制体积与像素）。

---

## 🧬 仓库速览

两个应用相互独立、各自带 `package.json` 与 lockfile；**部署时作为同一个 EdgeOne Makers 项目**（根目录 `apps/cms`）一起上线，前后台同域名：

| 📦 目录     | 🚀 应用  | 🧰 技术栈                        | 💡 说明                                                                     |
| ----------- | -------- | -------------------------------- | --------------------------------------------------------------------------- |
| `apps/blog` | 博客前端 | 🌠 Astro 7（静态站）             | 文章 / 随笔 / 归档 / 搜索 / RSS / 关于页，构建时从后台拉取内容              |
| `apps/cms`  | 内容后台 | 💼 Payload CMS 3.91 + Next.js 16 | 文章 / 随笔 / 项目 / 分类标签 / 站点设置 / 导航管理，是内容的**唯一数据源** |

```
cloud/
├── 📦 apps/
│   ├── 🌠 blog/                    # 博客前端（源自 clay-blog，视觉复刻 blog.liushen.fun）
│   │   ├── astro.config.mjs                    # Astro 配置（含 payload-hot-reload）
│   │   ├── src/                                # 页面 / 组件 / content collections / 样式
│   │   │   ├── content.config.ts               # posts / notes / projects 集合定义
│   │   │   └── lib/
│   │   │       ├── payload-api.ts              # 后台 REST 客户端（文章/随笔/项目/设置/导航）
│   │   │       ├── payload-loader.ts           # Astro loader：从后台载入并轮询变化
│   │   │       ├── site-defaults.ts            # 站点默认值（后台缺失时兜底）
│   │   │       ├── site-settings.ts            # 从后台读取站点设置
│   │   │       └── posts.ts                    # 站点信息与文章排序等工具
│   │   ├── public/                             # 静态资源
│   │   │   ├── fuse/                           # Fuse 设计系统（复刻 blog.liushen.fun）
│   │   │   └── images/footer-animals.png       # 页脚插画（来自 ThriveX，见来源说明）
│   │   ├── patches/                            # astro 本地开发补丁（中文路径编码）
│   │   ├── package.json                        # 独立依赖 + lockfile
│   │   ├── .env.example                        # 站点环境变量示例
│   │   └── README.md                           # 博客使用说明
│   └── 💼 cms/                     # → EdgeOne Makers 项目（后台 + 托管前台产物）
│       ├── src/payload.config.ts               # Payload 主配置
│       ├── src/collections/                    # Posts / Notes / Projects / Categories / Tags / Media / Users
│       ├── src/globals/                        # SiteSettings / Navigation
│       ├── src/lib/                            # blog-render（区块渲染）/ blog-sync（数据同步）/ sync-cache
│       ├── src/app/api/                        # blog-sync / blog-sync/stream / site-icon / visitor-info / waline
│       ├── src/app/[[...path]]/route.ts        # catch-all：返回静态外壳并注入最新数据
│       ├── src/migrations/                     # Postgres 迁移（含 projects 集合）
│       ├── next.config.mjs
│       ├── scripts/                            # copy-blog-to-public / prerender-blog-shells / verify-* / warmup 等
│       ├── src/lib/render/                     # 服务端渲染层：按页面拆分的区块渲染器（门面是 src/lib/blog-render.tsx）
│       ├── package.json                        # 独立依赖 + lockfile
│       └── tsconfig.json
├── 📦 packages/shared/               # 跨应用共享模块（html-safety / post-utils / site-icon / navigation 等）
├── 📄 package.json                # 根编排脚本（唯一 devDependency：prettier），exports 暴露 ./shared/*
├── 📌 .gitignore
├── 📝 AGENTS.md                   # 项目规则：Gitmoji + Conventional Commits 提交规范
├── 🎨 .prettierrc.json / .editorconfig   # 格式化规则（两端同源，编辑器与 CLI 结果一致）
├── 🤖 .github/workflows/ci.yml    # 提交门禁：lint + 单测 + typecheck + 注入 / CSP / 渲染校验 + 格式检查
├── 📚 docs/adr/                   # 架构决策记录（唯一允许入库的 docs 子目录）
├── 📜 LICENSE                      # GPL-3.0 全文
└── 🙏 THIRD-PARTY-NOTICES.md       # 第三方来源与署名（clay-blog / blog.liushen.fun / ThriveX）
```

> `packages/shared` 是 npm workspace 子包，包名 `cloud-blog`，通过 `exports` 的 `./shared/*` 子路径导入，
> 如 `import { ... } from 'cloud-blog/shared/html-safety'`。两个应用各自声明 `"cloud-blog": "*"` 即可。
>
> 整个仓库是 **npm workspaces**（根 `package.json` 的 `workspaces: ["apps/*", "packages/*"]`），
> 依赖统一提升到根 `node_modules/`，**根目录一次 `npm install` 装好全部**。
> 两个应用对上游包的补丁（`patches/*.patch`）由根目录的 `postinstall` 统一通过 `patch-package` 应用。

---

## 🏗️ 内容架构

> [!IMPORTANT]
> 写博客的**所有内容都放进后台**，前台**不再维护本地 Markdown / JSON 数据**。

- 🗄️ **数据源**：`apps/cms` 的 Payload 集合是唯一事实来源 — 文章（Posts）、随笔（Notes）、项目（Projects）、分类（Categories）、标签（Tags），外加两个全局：站点设置（SiteSettings）与导航（Navigation）。
- 📡 **前台取数**：`apps/blog` 通过 Astro content loader（`payload-loader.ts`）在构建 / 开发时从后台 REST API 拉取 posts / notes / projects；站点名称、描述、作者在后台缺失时回退到 `lib/site-defaults.ts` 的默认值。
- 🧩 **关于页项目**：开源项目与资源下载卡片全部来自后台 `projects` 集合（按 `group` 分组聚合），不再依赖 GitHub API 构建时抓取或本地缓存 JSON。
- 🔥 **首屏就是最新数据**：`apps/cms` 的 catch-all 路由（`src/app/[[...path]]/route.ts`）在返回 HTML 前，会用 `blog-render` 按后台最新数据渲染区块并**直接注入静态外壳**，所以打开页面不会先闪一下构建时的旧内容。博客 HTML 单独放在 `apps/cms/public/__blog/`（不能摊在 `public/` 根下，否则会被静态托管直接命中、绕过注入）。
- 🔁 **页面打开后继续同步**：后台数据变更后，已打开的页面通过轮询（`/api/blog-sync?version=1` 版本探测 + 全量区块，SSE `/api/blog-sync/stream` 亦可）局部替换带 `data-sync-block` 锚点的区块；站点图标、歌单等**运行时值**随同一次响应下发，由前台脚本直接应用。服务端已注入过的区块带 `data-sync-version`，版本一致时客户端不会重复改写 DOM。
- 🧱 **外壳缺失有模板兜底**：新增文章在静态产物里还没有对应 HTML 时，按「同形模板外壳」即时渲染，不会 404。

> [!IMPORTANT]
> 区块约定：`blog-render` 里每个渲染函数返回的是**锚点元素的 innerHTML**（不含外层容器），
> 与 `*.astro` 模板中 `<xxx data-sync-block="id">` 一一对应。若返回里再带一层同名容器，
> 每次同步都会多套一层（双层边框/内边距）。

```mermaid
flowchart LR
  B[💼 Payload CMS 后台] -->|响应时注入区块| D[🌐 浏览器页面]
  B -->|loader 构建时取数| A[🌠 Astro 前端]
  A -->|静态外壳 public/__blog| C[cms catch-all 路由]
  C -->|注入最新数据| D
  B -->|轮询 / SSE 增量更新| D
```

---

## 🚀 本地开发

> [!IMPORTANT]
> **本地开发默认连的是线上 Supabase Postgres 库**（`apps/cms/.env.local` 已配好），
> 与生产共用同一个数据库 —— 这是有意设计，不是失误：本地看到的内容/评论就是线上真实数据。
> 因此：
>
> - **直接 `npm run dev:cms` 起后台即可，无需本地 PG**（本地绿色版 PG 的 `dev:cms:warm` 仍保留，
>   但需要本机装好 `D:\pglocal`，默认路径未安装时不要用它）。
> - 本地改动（后台改文案、发文章、评论、建标签）**会直接写进线上库**，前台轮询也会把线上改动拉进本地，属正常现象。
> - 评论服务（`/api/waline`）同样指向线上 Supabase：`.env.local` 里除 `POSTGRES_URL`（给 Payload）
>   外还配了 Waline 用的拆分变量组（`POSTGRES_HOST/PORT/USER/PASSWORD/DATABASE` + `POSTGRES_PREFIX=wl_` +
>   `POSTGRES_SSL=true`），表 `wl_comment / wl_counter / wl_users` 已在线上 `public` schema 就位。

### 快速开始（连线上库）

```bash
# 🛠️ 首次：在仓库根目录安装全部依赖（workspace 一次装好）
npm run setup

# 🖥️ 终端 1：博客前端 → http://localhost:3000
npm run dev:blog

# 🗄️ 终端 2：内容后台（直连线上 Supabase）→ http://localhost:9527
npm run dev:cms

# ⚡ 或：一条命令同时起前后台
npm run dev:all
```

> 起 CMS 后首次访问后台页面（`/admin`）会触发 Turbopack 冷编译，可能 30–60s 才返回 200；
> 评论/同步接口（`/api/blog-sync`、`/api/waline/api/comment`）首请求也会编译一遍，重试即正常。
> 建议先跑 `npm run dev:proxy`（端口 4321，同源代理）把 SSE/评论的同源行为验证掉。

### 可选：本地独立 Postgres（绿色版）

若你想让本地与线上**物理隔离**（避免误写线上数据），可改用本地 `D:\pglocal` 绿色版 PG：

```bash
# 起本地 PG + 后台（端口 5433，库 blog_dev）
npm run dev:cms:warm     # 按需启停 PG，零常驻；首次需手动 import schema（见 apps/cms/scripts/waline/schema.sql）
# 或不起预热
npm run dev:local --workspace=apps/cms
```

- 本地 PG 需要自备 `waline_user` 角色与 `waline.wl_*` 表结构（`apps/cms/scripts/waline/README.md` 有说明）；
  不装本地 PG 就走上面的线上库模式。
- ⚠️ 本地 PG 模式下 Waline 的拆分变量回落 `.env`（`127.0.0.1:5433` + `waline_user`），与 Payload 的
  `POSTGRES_URL`（仍指向 Supabase）各走各的；两套连接的 schema 前缀都是 `wl_`，但表所在的
  search_path 不同（本地 `waline` schema，线上 `public` schema），按 README 建对应表即可。

### 通用说明

- 📡 前端构建/开发时从后台 API（`PUBLIC_PAYLOAD_URL`，默认 `http://localhost:9527`）拉取内容；**后台未运行时文章/随笔/项目为空**，但页面仍可正常访问（站点默认值兜底）。
- ⏱️ dev 启动后 20s 内对后台的请求用 5s 短超时：CMS 还没起或正在冷编译时，loader 秒级回退 `dev-fixtures/` 假数据，`astro dev` 几秒就能 ready；之后的轮询仍用 30s 长超时，后台起来后自动切回真实数据。
- ⚡ 开发期后台数据变更会热同步到前台页面（`payload-hot-reload`：loader 检测变化后 touch 标记文件并广播整页刷新；生产走 SSE + 轮询）。
- 🔀 需要**同源 `/api/*`**（验证评论、SSE 等依赖同源的行为）时，用 `npm run dev:proxy`：它会在 `4321` 起一个代理并把 Astro 一并拉起；纯 UI 调试跑 `dev:blog` 单进程即可。

---

## 🗝️ 环境变量

`apps/blog/.env`（参考 `apps/blog/.env.example`）：

| 🎛️ 变量                                           | 💡 用途                                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `SITE_URL`                                        | 站点正式域名（RSS / sitemap / canonical），构建时写入静态产物                         |
| `PUBLIC_PAYLOAD_URL`                              | Payload 后台地址，本地默认 `http://localhost:9527`；线上填**真实域名**（不带 `/api`） |
| `PUBLIC_WALINE_URL`                               | 💬 Waline 评论服务地址；留空默认同域 `/api/waline`（前后台同域部署无需配置）          |
| `PUBLIC_NETEASE_PLAYLIST_ID` / `PUBLIC_MUSIC_API` | 🎵 音乐播放器歌单                                                                     |

> 前台取数地址的优先级：`PUBLIC_PAYLOAD_URL` → `SITE_URL`（一体化部署前后台同域）→ `http://localhost:9527`。

`apps/cms` 环境变量（复制 `apps/cms/.env.example` 为 `.env`；本地开发同样默认 postgres）：

| 🎛️ 变量                                     | 💡 用途                                                                                                                                                                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_DRIVER`                           | `postgres`（默认，本地与生产一致）/ `sqlite`（保留的历史分支，迁移是 Postgres 方言，不推荐）                                                                                                                                                     |
| `POSTGRES_URL`                              | 连接串：`.env.local` 已配**线上 Supabase**（本地默认即连线上库）；要物理隔离时改成本地 `postgresql://postgres@127.0.0.1:5433/blog_dev`                                                                                                           |
| `POSTGRES_HOST/PORT/USER/PASSWORD/DATABASE` | Waline 用的**拆分变量组**：与 `POSTGRES_URL` 分离，各读各的。`.env.local` 已把这套指向线上 Supabase（含 `POSTGRES_PREFIX=wl_` + `POSTGRES_SSL=true`）；本地 PG 模式下回落 `.env` 里的 `127.0.0.1:5433` + `waline_user` |
| `PAYLOAD_SECRET`                            | Payload 加密密钥（生产必填）                                                                                                                                                                                                                     |
| `PAYLOAD_FORCE_PUSH=0`                      | 连**线上库**时保持 `0`：dev 的 push 会改生产库 schema。首次向全新库建表时才临时设 `1`                                                                                                                                                            |

> [!NOTE]
> 本地 `.env`（绿色版 PG）与 `.env.local`（线上 Supabase）**同时存在**时，`.env.local` 覆盖 `.env`。
> 这是当前有意配置（dev = prod 同库），详见上面「本地开发」段。

---

## 🚢 部署到 EdgeOne Makers（一体化：前台 + 后台同一个项目）

前后台部署在**同一个 EdgeOne Makers 项目**里，同域名：`/` 是博客，`/admin`、`/api` 是 Payload 后台。

| 🧭 配置项  | 🔧 值                                                                                                             |
| ---------- | ----------------------------------------------------------------------------------------------------------------- |
| 仓库根目录 | `apps/cms`                                                                                                        |
| 框架预设   | `Next.js`（必须是这个，否则 catch-all 路由与 SSR 不生效）                                                         |
| 构建命令   | 见 `apps/cms/edgeone.json`（装依赖 → `astro build` → 图标优化 → `next build` → 复制产物 → 静态化页面 → 注入断言） |
| 输出目录   | `.next`                                                                                                           |
| Node 版本  | 22.21.1（EdgeOne 预装版本；Astro 7.4.x 的 `>=22.22.0` 仅是 EBADENGINE 警告，不阻断构建）                         |

**环境变量要配在 cms 项目上：**

| 🎛️ 变量                  | 💡 用途                                                    |
| ------------------------ | ---------------------------------------------------------- |
| `DATABASE_DRIVER`        | `postgres`                                                 |
| `POSTGRES_URL`           | Supabase / Neon 连接串                                     |
| `PAYLOAD_SECRET`         | Payload 加密密钥                                           |
| `NEXT_PUBLIC_SERVER_URL` | 站点正式域名（如 `https://blog.iceuu.icu`）                |
| `SITE_URL`               | 同上（Astro 构建用：canonical / RSS / sitemap）            |
| `PUBLIC_PAYLOAD_URL`     | **只要域名**（如 `https://blog.iceuu.icu`），不要带 `/api` |
| `PAYLOAD_FORCE_PUSH=1`   | 仅首次建表用，建完请删掉                                   |

> [!WARNING]
>
> - `PUBLIC_PAYLOAD_URL` / `SITE_URL` 必须是**真实线上域名**。若留占位域名，Astro 构建时拉不到后台数据，
>   会退化成「模板默认文案 + 0 篇文章」，并且**不会生成任何文章详情页**（`/posts/*` 全部 404）。
>   构建日志里会打印明确的 `[payload-loader] ⚠️` 提示。
> - 首次部署（站点还没上线时）构建必然拉不到数据，属正常；上线后在控制台填好域名重新部署一次即可。
> - **Supabase 根证书随仓库提交**（`apps/cms/certs/supabase-ca.pem`），构建时由
>   `scripts/ensure-supabase-ca.mjs` 复制进函数包，别删、别加进 `.gitignore`。
>   ⚠️ **连接串里不要写 `sslmode` / `sslrootcert` / `sslcert` / `sslkey`**：
>   pg 会用连接串的解析结果覆盖显式传入的 ssl 配置，把它整个清成 `{}`，
>   注入的 CA 随之丢失 → 连库报 `self-signed certificate in certificate chain`
>   → Payload 初始化失败 → `/admin` 与 `/api/*` 全站 500（2026-10-12 线上事故根因）。
>   代码已会自动剔除这些参数并打印 `[payload] Postgres TLS` 摘要；
>   部署后访问 `GET /api/health` 核对 `pgTls.ssl.hasCa === true` 即可确认证书真的生效。
> - **Serverless 无持久磁盘，线上必须用 `postgres` 托管库**（项目已内置 `@payloadcms/db-postgres`，并带 `projects` 集合的迁移）。SQLite 分支仅作保留：`migrations/` 是 Postgres 方言，用它无法复用线上迁移，不推荐。
> - CMS 依赖 Node 运行时与 `sharp`，请在 Makers 中选择支持 Node/Next SSR 的方案（而非纯边缘函数）。
> - **运行时常量**：SSE 与内存缓存均为单实例级；EdgeOne 多实例时靠 5s TTL 快照 + 前台轮询兜底，最终一致。
> - 代码更新后需**重新部署**才会生效；若仓库有新迁移，请在部署时执行（`payload migrate`）。
> - 站点图标等后台内容**首次部署后无需再为换图重新部署**：`/api/site-icon/*` 在运行时按最新 `siteIcon` 生成。

### 📌 部署后必做的一次验收：HTML 是否真的走了静态层

`build:all` / `edgeone.json` 里的 `prerender-blog-shells.mjs` 会把 13 个页面写成
`apps/cms/public/<path>/index.html`（真正的静态文件，带 100 KB 内的完整首屏内容）。
EdgeOne 的规则是「静态资源优先于函数」，所以这些页面本应直接由 CDN 直出，
不再每次都进云函数。**但 `public/index.html` 会不会被 `/` 命中，本机无法验证**（无外网），
部署后请用下面两条命令确认：

```bash
# 1) 首页：期望 eo-cache-status: Cache Hit、content-encoding: br、≈40-100KB
curl -s -D - -o /dev/null -H 'accept-encoding: br, gzip' https://blog.iceuu.icu/

# 2) 子页面对照（这一条在修复前就已确认有效，可作基线）
curl -s -D - -o /dev/null -H 'accept-encoding: br, gzip' https://blog.iceuu.icu/about
```

判定与处置：

| 结果                                        | 含义                           | 处置                                                                                              |
| ------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------- |
| `Cache Hit` + `br` + 数字明显变小           | 静态层直出，改造生效           | 无需操作                                                                                          |
| 仍是 `Cache Miss` + `content-encoding` 缺失 | `/` 没命中 `public/index.html` | 在 `apps/cms/edgeone.json` 加 `rewrites: [{"source":"/","destination":"/index.html"}]` 后重新部署 |
| `Cache Hit` 但内容不是最新文章              | 静态副本老化                   | 正常，客户端 SSE + 30s 轮询会自动换成最新区块，下次构建会刷新文件                                 |

> 未直接预置 `rewrites` 的原因：EdgeOne Makers 的 `edgeone.json` 是否支持该字段
> 无法在本地确认（文档未覆盖，仓库内也无先例）。先在没有任何 `rewrites` 的干净状态下
> 部署一次，让事实来决定要不要加，比盲加一个可能让部署直接失败的字段更稳妥。

---

## 🛟 运维：备份与探活（GitHub Actions）

数据只在东京 Supabase 一份（免费层没有 PITR / 自动备份），媒体也只在同一个 Storage 桶里。
两条工作流补上这块保险：

| 工作流                      | 频率                     | 做什么                                                                                     |
| --------------------------- | ------------------------ | ------------------------------------------------------------------------------------------ |
| `.github/workflows/backup.yml` | 每周一 04:10（北京时间） | `apps/cms/scripts/backup.mjs` 全量导出 Postgres `public` 全部表 + 媒体文件，**AES-256-GCM 加密**后作为 artifact 保留 90 天 |
| `.github/workflows/uptime.yml` | 每 10 分钟               | `apps/cms/scripts/uptime-check.mjs` 探活 `/`、`/api/blog-sync?digest=1`、`/about`（可选 `/api/health`）；失败则 job 变红（GitHub 自动邮件）+ 可选 webhook 告警 |

**要在 GitHub 上配的 Secrets**（Settings → Secrets and variables → Actions）：

| Secret | 用途 |
| --- | --- |
| `POSTGRES_URL` | Supabase 连接串（与线上 CMS 同一份；备份与探活不需要 `PAYLOAD_SECRET`） |
| `SUPABASE_S3_ACCESS_KEY_ID` / `SUPABASE_S3_SECRET_ACCESS_KEY` | Storage S3 接入密钥（媒体备份用） |
| `SUPABASE_BUCKET` | 如 `blog-media` |
| `SUPABASE_PROJECT_REF` | 项目 ref，用于推导 S3 endpoint（也可另配 `SUPABASE_S3_ENDPOINT`） |
| `BACKUP_PASSPHRASE` | 备份加密口令（≥12 位）。**另存一份**——丢了就解不开备份 |
| `HEALTH_TOKEN`（可选） | 与线上 CMS 的 `HEALTH_TOKEN` 一致时，探活会一并检查 `/api/health` |
| `ALERT_WEBHOOK_URL`（可选） | 飞书机器人 webhook 等，探活失败时额外推送一条 |

- **为什么必须加密**：本仓库是公开仓库，Actions artifact 有读权限的人都能下载；备份里含用户密码哈希、评论 IP、站点设置等敏感数据。
- **定时任务只在默认分支 `main` 上生效**，提交到 `dev` 不会触发；首次需要先把两条工作流合并到 `main`，并配好上面的 Secrets（缺 Secrets 时 backup job 会直接报缺哪些项）。
- 本地想手动备份（输出到 `apps/cms/.backup/`，已 gitignore）：
  ```bash
  node apps/cms/scripts/backup.mjs                 # 明文，含敏感数据，用完记得删
  BACKUP_PASSPHRASE=xxx node apps/cms/scripts/backup.mjs --encrypt
  BACKUP_PASSPHRASE=xxx node apps/cms/scripts/backup.mjs --decrypt apps/cms/.backup/cloud-blog-backup-<时间>.json.gz.enc
  node apps/cms/scripts/uptime-check.mjs           # 本机探活一次线上
  ```
- 备份是逻辑导出（JSON，含 `meta` 行数与媒体 base64），用于灾难恢复时按表回填或人工取数，**不是**直接 `psql < dump.sql` 的物理备份。

---

## 🛡️ 安全基线：CSP 现在是 Report-Only

全站已下发 `Content-Security-Policy-Report-Only`，**观察模式，不拦截任何请求**。后台
（Payload + vditor + lexical）内联脚本、内联样式、`eval` 都很多，直接上强制模式会白屏，
所以先用观察模式收集真实违规分布，跑几天再收紧、再切强制。

### 一份策略，两处下发

这是这套配置最容易踩的地方：**同一份 CSP 必须在两个地方各写一遍**。

| 位置                       | 覆盖谁                                                                                    |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `apps/cms/next.config.mjs` | 走 Node 函数的响应：`/admin`、`/api/*`，以及没有被静态化命中的页面                        |
| `apps/cms/edgeone.json`    | 静态层直出的文件：静态化后的 `public/<path>/index.html`、`/_astro/*`——**根本不经过 Next** |

只改一处的话，页面会一半有 CSP 一半没有，而"没有"在浏览器里毫无报错。所以策略字符串的
唯一来源是 `apps/cms/csp-policy.mjs`，两处引用它，并由
`apps/cms/scripts/verify-csp-sync.mjs` 在 CI 与构建链里逐字比对。这个脚本同时校验
`frame-src` 覆盖了 `shared/md-sanitize-schema.mjs` 的 `MD_IFRAME_HOSTS` ——
净化器放行、CSP 拦掉，会表现为"审核通过但内容不显示"，极难从现象反推。

### 看收集到的违规

```bash
# 生产环境必须配 CSP_REPORT_TOKEN，否则 GET 一律 404（不暴露端点存在）
curl -s -H "x-csp-token: $CSP_REPORT_TOKEN" https://blog.iceuu.icu/api/csp-report | jq
```

返回按 `指令 + 被拦 host` 聚合的 top 100。`total` 一直在涨但 `keys` 卡在 1000，
说明聚合表满了、出现了新类型，需要提高 `MAX_KEYS`（`apps/cms/src/app/api/csp-report/route.ts`）。

计数是单实例内存（与 `sync-cache` 同口径），多实例各算各的、冷启动清零 —— 用途是看趋势，
不是精确审计。

### 切强制模式的条件

1. 收集到的违规全部落在策略已放宽的项里（`unsafe-inline`、`unsafe-eval`、`https:` media 等）；
2. 没有任何 `inline` / `eval` 类违规出现在非预期页面；
3. 届时把 `csp-policy.mjs` 的 `CSP_HEADER_NAME` 改成 `Content-Security-Policy`，
   两处（`next.config.mjs` 与 `edgeone.json`）一起生效，`verify-csp-sync.mjs` 会拦住漏改。

逐步收紧的现实路径是先给**前台**（静态页 + 已定稿的内联脚本）上 nonce、后台继续保持宽松；
后台的内联是 vditor/lexical 的固有形态，短期收不掉。

---

## 🧰 脚本说明

| 📜 脚本                                      | ✨ 作用                                                                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `npm run dev:all`                            | 一条命令同时启动后台（9527）与前台（3000）                                                                            |
| `npm run dev:cms`                            | 起后台（默认 `.env.local` 连线上 Supabase）                                                                            |
| `npm run dev:cms:warm`                       | 本地一键：起**本地** PG → 起后台 → 预热常用接口（需 `D:\pglocal`；不装本地 PG 就用 `dev:cms`）                         |
| `npm run build:all`                          | 构建前台 + 后台，把博客产物复制进 CMS 的 `public/`，再静态化页面并跑注入断言                                           |
| `npm run sync:blog`                          | 把最新博客外壳同步到 CMS（`apps/cms/scripts/sync-blog-shells.mjs`）                                                    |
| `apps/cms/scripts/copy-blog-to-public.mjs`   | 构建站点后把博客产物复制到 CMS public 目录（`build:all` 时执行）                                                       |
| `apps/cms/scripts/prerender-blog-shells.mjs` | 把外壳复制成可直接被静态层命中的页面（`public/<path>/index.html`），绕过函数渲染直出                                   |
| `apps/cms/scripts/verify-html-inject.mjs`    | 53 条断言校验 `data-sync-block` 注入逻辑（`npm run verify:html-inject`，CI 与构建均执行）                              |
| `apps/cms/scripts/verify-csp-sync.mjs`       | 校验 CSP 策略在 `next.config.mjs` 与 `edgeone.json` 两处逐字一致（`npm run verify:csp`，CI 与构建均执行）              |
| `apps/cms/scripts/verify-render-parity.mjs`  | 42 个页面用例比对渲染输出与基线是否逐字相同（`npm run verify:render`，CI 与构建均执行；`--update` 重算基线）           |
| `apps/cms/scripts/warmup.mjs`                | 部署后 / 开发期预热后台接口                                                                                            |
| `apps/cms/scripts/pg.mjs`                    | 本地绿色版 Postgres 的 `start` / `stop` / `status`                                                                     |
| `apps/cms/src/scripts/import-markdown.ts`    | 把历史 `apps/blog/src/content` 的 Markdown 导入后台（`npm run import:data`），用于一次性数据迁移，日常维护均在后台完成 |
| `npm run typecheck`                          | 两个应用的类型检查（`astro check` + `tsc --noEmit`）                                                                   |
| `npm test`                                   | `node:test` 单元测试（净化白名单 / 评论渲染 / 播放器纯逻辑，安全关键路径）                                             |
| `npm run lint`                               | ESLint 检查（`lint:fix` 自动修复），CI 零告警门禁                                                                      |
| `npm run fmt`                                | 用 Prettier 格式化全仓（`fmt:check` 只检查、`fmt:changed` 只看 git 改动）                                              |

---

## 📜 许可证

**GPL-3.0** ⚖️ — 详见根目录 [LICENSE](LICENSE)。

为什么不是 MIT：

- 前台基底 **clay-blog 是 MIT**（宽松，可与 GPL 共存）；
- 但项目里包含一件来自 **ThriveX-Blog（GPL-3.0）** 的静态素材（页脚动物插画），
  GPL-3.0 具有传染性，**只要分发其中一部分，整体就必须以 GPL-3.0 发布**；
- 因此本仓库整体采用 **GPL-3.0**：你可以自由使用、修改、分发，但**衍生作品也必须以 GPL-3.0 开源**，并保留原作者署名。
- `blog.liushen.fun` 的 Fuse 样式为复刻，版权归原作者；本项目仅作个人博客学习使用，完整来源见上文「项目来源与致谢」。

第三方来源与署名全文见 **[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)**。

---

<div align="center">

🙏 感谢 [clay-blog](https://github.com/laogou717/clay-blog)、[blog.liushen.fun](https://blog.liushen.fun/) 与 [ThriveX-Blog](https://github.com/LiuYuYang01/ThriveX-Blog) 的设计与开源工作

Made with ❤️ · 记录 AI、代码、网站搭建和技术观察

</div>
