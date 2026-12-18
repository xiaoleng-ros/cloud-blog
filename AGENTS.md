# 项目规则（在本仓库工作的 Agent 必须遵守）

## Git 提交信息规范：Gitmoji + Conventional Commits

所有提交必须使用「按类型选图标」的格式，**禁止无图标提交，禁止所有提交统一用 ✨**：

```text
<emoji> <type>(<scope>): <subject>
```

- **emoji**：必须根据本次提交的主要类型，从下方映射表中选择对应图标（`feat` → ✨、普通 `fix` → 🐛、安全修复 → 🔒 等）。
- **type**：`feat` / `fix` / `docs` / `style` / `refactor` / `perf` / `test` / `chore` / `build` / `ci` / `revert` 等。
- **scope**：可选，写简短模块名（如 `site`、`cms`、`blog`、`sync`、`front`、`安全+dev同步`、`前台页脚`）；跨模块可用 `+` 连接。
- **subject**：简体中文，简洁说明「做了什么」，不以句号结尾。
- emoji 与 type 之间保留一个空格；冒号后保留一个空格。
- 一个提交包含多种改动时，按**主要意图**选一个主类型；次要内容写进 body。
- body 可用 `- ` 列表补充要点；破坏性变更写 `BREAKING CHANGE: ...`。
- 提交前用 `git log -1 --pretty=%s` 自查是否符合格式、图标是否与类型匹配。

### 类型 / 场景 → 图标映射（必须遵守）

| 类型 / 场景 | 图标 | 示例 |
| --- | --- | --- |
| `feat` 新功能 | ✨ | `✨ feat(site): 新增站点图标运行时实时生效` |
| `fix` 普通 Bug 修复 | 🐛 | `🐛 fix(sitemap): 修复运行时报错并补 basename 兜底` |
| `fix` 安全相关（访问控制 / 密钥 / 认证 / 权限 / 加固） | 🔒 | `🔒 fix(安全+dev同步): 访问控制/密钥/飞书加固，dev 轮询改为指纹探测` |
| `fix` 紧急线上修复 / hotfix | 🚑 | `🚑 fix(api): 修复线上登录接口 500` |
| `fix` 小修补 | 🩹 | `🩹 fix(friends): 修复友链空态图标偏移` |
| `style` 界面 / 样式 / 外观调整 | 💄 | `💄 style(home): 调整首页卡片间距` |
| `style` 代码格式（不影响功能） | 🎨 | `🎨 style(cms): 统一渲染层引号与缩进` |
| `refactor` 重构 | ♻️ | `♻️ refactor(render): 拆分渲染层区块` |
| `perf` 性能优化 | ⚡ | `⚡ perf(build): 首屏图片改用 WebP` |
| `docs` 文档 / 注释 / 规范 | 📝 | `📝 docs(commit): 新增 Gitmoji 提交规范与类型图标映射` |
| `test` 测试 | ✅ | `✅ test(render): 补充注入逻辑用例` |
| `chore` 杂项 / 配置 | 🔧 | `🔧 chore(config): 更新构建环境变量` |
| `chore` 清理 / 删除无用代码 | 🧹 / 🔥 | `🧹 chore(repo): 清理本地调试文件` |
| `chore` 工具链 / 开发者体验 | 🛠️ / 🧑‍💻 | `🛠️ chore(scripts): 新增一键启动脚本` |
| `build` 构建系统 / 依赖 | 📦 | `📦 build(deps): 升级 Astro 版本` |
| `ci` 持续集成 / 部署 | 🚀 / 💚 | `🚀 ci(deploy): 新增 EdgeOne 部署工作流` |
| `revert` 回滚 | ⏪ | `⏪ revert(site): 回滚站点设置同步改动` |
| 破坏性变更 | 💥 | `💥 feat(api): 移除旧版接口` |
| 文案 / 拼写修正 | ✏️ | `✏️ fix(copy): 修正页脚错别字` |
| 国际化 | 🌐 | `🌐 feat(i18n): 新增英文界面` |
| 响应式 / 移动端适配 | 📱 | `📱 feat(blog): 优化移动端导航` |
| 无障碍 | ♿️ | `♿️ fix(a11y): 补全按钮 aria-label` |
| 依赖升级 / 降级 / 新增 / 固定版本 | ⬆️ / ⬇️ / ➕ / 📌 | `⬆️ chore(deps): 升级 Next.js` |
| 重命名 / 移动文件 | 🚚 | `🚚 refactor(shared): 移动图标工具到 shared` |
| 类型定义 | 🏷️ | `🏷️ feat(types): 补充站点设置类型` |
| 发布版本 | 🔖 | `🔖 chore(release): 发布 v1.2.0` |
| 进行中（不要合并） | 🚧 | `🚧 wip(site): 图标端点开发中` |
| 合并分支 | 🔀 | `🔀 chore(merge): 合并 main 到 feature` |

### 易错点

- 安全修复（权限、密钥、认证、加固）用 **🔒 fix**，不要用普通 🐛。
- 界面样式改动用 **💄 style**；纯代码格式调整才用 🎨 style。
- 只有新功能才用 **✨ feat**；不要为了好看把所有提交都标成 ✨。
- 图标必须与 type 对应；不确定时按「这次提交的主要意图」选最贴近的一行。
