# 本仓库二开说明（fork 自 xingkongliang/skills-manager v1.48.0）

- 上游：https://github.com/xingkongliang/skills-manager （MIT，v1.48.0 = `9d67d8a`）
- 本仓库：`D:\AIwork\skills-manager-fork`，分支 `aih/doubao-mcp`
- 远端：`origin` / `upstream` 均指上游仓库（尚未推到个人 GitHub；推到个人 fork 后再改 `origin`）

## 构建（Windows）

环境：VS 18 Community（`D:\AppGallery\Microsoft Visual Studio\18\Community`，MSVC 14.51 + Windows SDK 10.0.26100）、Rust stable-x86_64-pc-windows-msvc（rustup 装在 `%USERPROFILE%\.cargo`）、Node 22 / pnpm 11。

`%USERPROFILE%\.cargo\config.toml` 已把 crates.io 换成 USTC 稀疏镜像（rsproxy 在这台机器上大量 502）。

```powershell
$env:PATH = "$env:USERPROFILE\.cargo\bin;" + $env:PATH
cd D:\AIwork\skills-manager-fork\src-tauri
cargo build --release --bin skills-manager-cli    # 首次 2m43s，增量 ~25s
cargo test  --release --lib tool_adapters         # 14 passed
```

产物：`src-tauri\target\release\skills-manager-cli.exe`（与 `D:\AIwork\ai-hub\vendor\skills-manager\skills-manager-cli.exe` 共用同一个库配置：`D:\AIwork\ai-hub\library`，192 个技能）。

## 改动记录

### M1 — 豆包工作适配器 + 安装检测修正（2026-12-24）

文件：`src-tauri/src/core/tool_adapters.rs`

1. 新增适配器 `doubao_work`（display_name `Doubao Work`）：
   - skills 目录：`AppData/Local/DoubaoWork/User Data/Default/.doubaowork/agent_mode/workspace/.user_skills`（用户技能；同级 `.skills` 是豆包 125 个内置技能，不动）
   - detect 目录：`AppData/Local/DoubaoWork`，附加 `AppData/Roaming/DoubaoWork`
   - 无项目级目录（`project_relative_skills_dir: None`），非递归
2. 修正 `is_installed()`：
   - 只有 `skills/` 一个子目录的 agent 目录视为"空壳"（批量安装器把 `software-copyright-materials` 铺到 30+ 个未安装的 agent 留下的），不算已安装；
   - `gemini_cli` 与 Antigravity 共用 `~/.gemini`，改为要求出现 Gemini 专属标记（`skills/`、`settings.json`、`oauth_creds.json`、`google_accounts.json`、`commands/`、`extensions/` 之一）。
   - 实测：同一台机器上「已安装」从 41 降到 14，且新识别出 `doubao_work`；`zencoder`、`adal`、`trae`、`qoder` 等空壳不再出现。
3. 新增测试：`doubao_work_uses_user_skills_dir`、`skills_only_shell_folder_is_not_an_installed_agent`；`cargo test --lib tool_adapters` 14/14 通过。
4. 实测 `skills deploy docx --agent doubao_work` → 在 `.user_skills` 建出指向库的 junction，`undeploy` 后恢复为空。

## 后续路线

- ✅ M2：MCP 管理子系统（已完成，见下）
- ✅ M3：套件 `children` 整体显示（已完成，见下）
- ✅ M4：CodeArts Doer 适配器 + 项目级自动发现 `projects discover` + 中文分类写入 tags（已完成，见下）
- M5：可选——把 `cline`（共享 `~/.agents/skills`）在显示层改名为"共享 .agents/skills"；插件只读登记页。

## 原则

- 每次改动小而可回上游：`tool_adapters` 检测修正、豆包适配器是通用能力，可拆成两个 upstream PR。
- 不修改上游的库格式/数据库结构；新增数据只走已有 catalog（JSON）与设置项。
- 在 fork 稳定前，`D:\AIwork\ai-hub\vendor\skills-manager\skills-manager-cli.exe` 原版保持不动。

### M5 — MCP 管理 GUI 页（Tauri command + React）（2026-12-24）

- Rust：新增 `src-tauri/src/commands/mcp.rs`（`mcp_list` / `mcp_status` / `mcp_show` / `mcp_apply` / `mcp_remove` 5 个 Tauri command，内部调 `core::mcp`，写操作走 `spawn_blocking`，catalog 缺失按空目录处理、损坏则报错；4 个单测）；`commands/mod.rs` 导出、`lib.rs` 的 `generate_handler!` 注册。
- 前端：新增 `src/views/Mcp.tsx`（MCP 页：catalog 路径 + 搜索、Agent 配置状态卡、「服务 × Agent」开关，开=`mcp_apply` 关=`mcp_remove`，toast 汇报、失败 banner/重试）；`src/lib/tauri.ts` 加 `mcpList/mcpStatus/mcpShow/mcpApply/mcpRemove` 封装与类型；`Sidebar.tsx` 导航项、`App.tsx` 路由 `/mcp`、`CommandPalette.tsx` 命令面板；`src/i18n/en.json`、`zh.json` 各加 39 行文案（`sidebar.mcp` + `mcp.*`）。
- 验证：`cargo check --lib --bins` ✅；`cargo test --release --lib commands::mcp` 4 passed；`cargo build --release --bin skills-manager-cli` ✅（1m12s）；`npm run build`（tsc + vite）✅ 2148 modules；ESLint（改动 3 个 TS 文件）0 error；`scripts/check-ui-spec.mjs`、`check-i18n.mjs`（zh 0 missing）✅。
- 注意：用 pnpm 安装时会生成 `pnpm-lock.yaml`/`pnpm-workspace.yaml`（已删，仓库用 `package-lock.json`）；pnpm 无锁解析到 `eslint-plugin-react-hooks@7.1.1` 会把上游既有文件报 `set-state-in-effect`，与本页无关。真实 Tauri 窗口烟测（`pnpm tauri:dev`）尚未跑。
- 后续可加：`mcp_show` 详情弹层、批量开关、dry-run 预览、catalog 条目编辑。

### M6 — 详情弹层与正式打包（2026-12-24）

- MCP 页新增「服务详情」弹层（`src/views/Mcp.tsx` 的 `McpDetailDialog`）：点服务名或详情按钮打开；展示 name/transport/tags/description/Command|URL/enabled_agents；原始配置 JSON 来自 `mcpShow(name, reveal)`，默认打码，可切换「显示敏感值 / Reveal secrets」；Esc / 点遮罩 / 关闭按钮退出；加载、失败重试、竞态保护齐全。`en.json`/`zh.json` 各 +11 个 `mcp.details.*` 键。
- 前端依赖：必须 `npm ci`（按 `package-lock.json`：@tauri-apps/api 2.10.1、plugin-* 2.3.5/2.6.0、cli 2.13.1）。用 pnpm 无锁安装会拉到新版 npm 包，`tauri build` 会因 Tauri 包版本不匹配直接拒绝。
- 打包：`tauri build --bundles nsis --config tauri.fork.conf.json`（内容 `{ "bundle": { "createUpdaterArtifacts": false } }`，上游 updater 产物需要签名私钥，本地打包临时关闭）。NSIS 工具首次下载可能超时，重试即可（缓存 `%LOCALAPPDATA%\tauri\NSIS`）。
- 产物（2026-12-24）：
  - `src-tauri\target\release\bundle\nsis\skills-manager_1.48.0_x64-setup.exe`（12.1 MiB）
  - `src-tauri\target\release\skills-manager.exe`（30 MiB 免安装桌面版，内嵌前端）
  - `src-tauri\target\release\skills-manager-cli.exe`（13.2 MiB）
  - 交付目录：`D:\AIwork\release\skills-manager-aih-1.48.0\` 与 `skills-manager-aih-1.48.0.zip`（含 README.txt）
- 验证：`npm run build` ✅、`npx eslint src/views/Mcp.tsx src/lib/tauri.ts` ✅ 0 error、`check-ui-spec` ✅、`check-i18n` ✅（zh 0 missing）；`cargo build --release` 两个 bin ✅；`skills-manager-cli.exe mcp list` 12 个、`agents list` 58/15；桌面版 GUI 启动烟测被官方版单实例锁挡住（`D:\AppGallery\skills-manager\skills-manager.exe` 正在运行，同 app 标识），未做实机点击验证。

### M2 — MCP 管理子系统（2026-12-24）

新增 `src-tauri/src/core/mcp.rs`（并在 `core/mod.rs` 导出、`Cargo.toml` 加 `toml_edit = "0.23"`），CLI 新增 `mcp` 子命令组。

数据：
- catalog：`<library>/mcp.servers.json`（即 `D:\AIwork\ai-hub\library\mcp.servers.json`，从 `ai-hub\catalog\mcp.servers.json` 复制而来，12 个服务，含中文说明；`--mcp-catalog <path>` 可覆盖）
- 状态：`<library>/mcp.state.json`（记录哪些 Codex 表是我们创建的 `codex_managed`）
- 备份：改写任何 agent 配置前复制到 `<library>/mcp-backups/<时间戳>-<文件名>`

支持的 agent 与格式（`mcp status` 可查）：

| agent key | 配置文件 | 写入形态 |
|---|---|---|
| `claude_code` | `~/.claude.json` → `mcpServers` | stdio `{type,command,args,env}`；http/sse `{type,url}` |
| `zcode` | `~/.zcode/cli/config.json` → `mcp.servers` | 同上 |
| `antigravity` | `~/.gemini/config/mcp_config.json` → `mcpServers` | http/sse `{serverUrl}`；stdio `{command,args,env}` |
| `codex` | `~/.codex/config.toml` → `[mcp_servers.<name>]` | 原生条目只改 `enabled = true/false`；不存在的条目新建表（支持 `type="sse"`、`env` 子表、`extra` 里的 `enabled/env_vars/startup_timeout_sec`） |

CLI 命令：
```powershell
$cli = "D:\AIwork\skills-manager-fork\src-tauri\target\release\skills-manager-cli.exe"
& $cli mcp list                        # 12 个服务的说明/传输/命令摘要/已启用 agent
& $cli mcp show figma                  # 单个定义；env 值与 url 里的 key/token 默认打码，--reveal 显示
& $cli mcp status [--agent codex]      # 各 agent 配置文件路径、已有服务器、enabled 列表、catalog 外条目
& $cli mcp apply  --agent claude_code codex --dry-run figma playwright   # 幂等写入（--agent 可多个）
& $cli mcp remove --agent codex figma  # Codex 原生条目只置 enabled=false，我们建的表直接删除
```

验证：
- 单测 `cargo test --release --lib mcp::` → 6 passed（各格式序列化、JSON 幂等 apply/remove、Codex 托管表/native 开关、URL/env 打码、show 错误）
- 真机实测：`claude_code` apply/remove `playwright` 后 `.claude.json` 与备份语义完全一致；`codex` apply/remove `sequential-thinking`（新建表）与开关原生 `cua_repl` 后 `config.toml` 与备份语义完全一致，重复 apply 报 `unchanged` 不再写文件。

未做：GUI 页面（后续可把 `mcp status/apply` 的 payload 直接喂给 Tauri command + React 页签）；Claude 项目级 `.mcp.json`（`mcp apply --project` 未做）。

### M3 — 套件整体显示（children）（2026-12-24）

文件：`src-tauri/src/bin/skills-manager-cli.rs`

- `SkillSummary` 新增字段 `children: Vec<String>`（`skip_serializing_if = "Vec::is_empty"`）：扫描技能目录里**嵌套的 `SKILL.md`**（任意深度，取 frontmatter `name:`，没有则用目录名），排序去重；普通技能没有该字段，输出不变。
- `list_skills` 计算 children；`skills show` / `skills status` 因为 flatten summary 自动带上。
- `skills list --query <词>` 现在也会匹配子技能名：搜 `design-philosophy` 命中套件 `ckw-design`，不再需要单独条目。
- 新增单测 `bundle_children_lists_nested_skills_only`：嵌套 frontmatter 名、无 frontmatter 用目录名、忽略 README.md、普通技能为空。

真机 `skills list` 结果（192 个技能里只有 2 个是套件，未拆分）：
- `ckw-design` → children: design-philosophy, design-spatial, design-system, design-thinking, deterministic-design
- `patent-disclosure-skill` → children: patent-application, patent-disclosure, patent-docket, patent-exam-policy, patent-oa, patent-reader, patent-search

### M4 — CodeArts Doer 适配器 + 项目自动发现 + 中文标签（2026-12-24）

1. `tool_adapters.rs` 新增适配器 `codeartsdoer`（display_name `CodeArts Doer`）：用户级 `.codeartsdoer/skills`、检测 `.codeartsdoer`、项目级 `.codeartsdoer/skills`（华为 CodeArts Doer 的工作区技能目录；测试 `codeartsdoer_uses_workspace_skills_dir`；适配器测试 15/15 通过）。
2. CLI 新增 `projects discover [--root PATH]... [--depth 5] [--all]`（只读，不登记）：
   - 用所有内置适配器的项目级目录（`.claude/skills`、`.codex/skills`、`.agents/skills`、`.zcode/skills`、`.codeartsdoer/skills` …，跳过 `AppData/…` 这类非项目路径）去扫 `--root` 目录树（默认当前目录）；
   - 输出每个项目的 `registered`（是否已登记）、`agents[].skills[]`（含 frontmatter 描述）、`other_files`；
   - 实机 `--root D:\AWorkSpace --root D:\MY --root D:\WORK` → 3 个项目：FHGX3\\src（codeartsdoer 21，已登记）、stock-abin（codeartsdoer 1，未登记）、agent-desktop-main（antigravity 2，未登记）；`--all` 还会列出 Ai_PDF、FHGX2 等空目录。
   - 单测 `project_rel_dirs_cover_builtin_adapters`。
3. 中文分类写入 tags（数据操作，用 fork CLI `skills tag add`）：192 个技能全部打上 `aih` 的中文分类标签（安全攻防、代码评审/调试、数据分析…），2 个套件额外打 `整体套件`；`skills list --tag 安全攻防` → 81 个。

### M7 — 中文描述（`description_zh`）（2026-12-24）

技能 `SKILL.md` 的 `description` 多为英文。字典由外部脚本生成（`D:\AIwork\ai-hub\tools\translate_skill_desc.py`，Google 翻译接口，增量按英文原文 sha1 比对），本仓库只**读**它：

`<library>/skill-descriptions.zh.json`

```json
{"version":1,"source":"google-gtx","updated":"2026-12-24 16:40:00",
 "descriptions":{"docx":{"zh":"中文描述","en_sha1":"<英文原文 sha1>"}}}
```

1. `core/skill_zh.rs`（新增）：`zh_path(base_dir)`、`parse_skill_zh(text)`、`load_skill_zh_from(path)`、`load_skill_zh(base_dir)`，返回 `HashMap<技能名, 中文描述>`。缺文件 / 坏 JSON / 结构不对 → 空表，不报错；空字符串条目跳过；也接受 `"name": "中文"` 的纯字符串写法。含 4 个单测。
2. CLI：`SkillSummary` 新增 `#[serde(skip_serializing_if = "Option::is_none")] description_zh: Option<String>`（`skills list` / `show` / `status` 都带，无译文时该键不出现，原有 JSON 结构不变）；`skills list --query` 同时匹配中文描述（`--query 错误赏金` 命中 `bug-bounty` 等）。单测 `zh_description_cache_is_listed_and_searchable`（锁 `LIBRARY_OVERRIDE`，临时库）。
3. 桌面端：`ManagedSkillDto.description_zh`（`get_managed_skills` / `get_skills_for_preset` / `managed_skill_by_id` 三处注入）；前端 `skillDescriptions.ts` 的 `skillDescriptionParts()` 统一给出 `primary`（中文）/`secondary`（英文原文）。库卡片、列表行、详情弹层（`DetailSheet.descriptionSecondary`）、技能选择行、命令面板、安装弹层搜索都用它：**中文在前，英文原文以 dim 小字保留**；搜索同时命中中英文。
4. 未做（有意）：不监听字典文件变化（桌面端刷新一次即生效）；`ProjectSkill`（工作区/项目详情里的项目级技能）暂时没有 zh 字段；不校验 `en_sha1`（过期检测在生成脚本侧）。

### M8 — ZCode 等多根目录工具：本地技能扫描合并共享根（2026-12-24）

问题：ZCode 设置页显示 196 个技能，本工具只显示 1 个。原因：ZCode 运行时读两个用户级根目录（从其 `app.asar` 的 `getUserZcodeSkillRoot` / `getUserAgentsSkillRoot` / `getWorkspaceZcodeSkillRoot` 确认）：`~/.zcode/skills`（我们部署的 1 个）和共享的 `~/.agents/skills`（184 个）。

1. `core/tool_adapters.rs`：`zcode` 适配器 `additional_scan_dirs: [".agents/skills"]`、`project_relative_skills_dir: Some(".zcode/skills")`（仅用于发现；部署仍落 `~/.zcode/skills`）。新增 `ToolAdapter::additional_existing_scan_roots() -> Vec<(前缀, 绝对根)>`（`additional_existing_scan_dirs()` 改为复用它）。测试 `zcode_uses_expected_default_paths`、`additional_existing_scan_roots_keep_configured_prefix`。
2. `commands/agent_workspace.rs`：`read_agent_local_skills` 现在扫主目录 + 所有 `additional_scan_dirs` 根；额外根来的技能 `relative_path` 带前缀（`.agents/skills/<dir>`），主目录同名（name / dir_name / canonicalize 真实路径）优先去重，结果仍按 name 排序。所有通过 `relative_path` 找技能的命令（`find_agent_skill`、`get_global_local_skill_document`、导入 / 更新 / 删除 / 回填）改走新的 `resolve_agent_local_skill_dir()`，安全校验（`ensure_safe_skill_relative_path` + `ensure_agent_skill_path`）不放松；额外根消失时不回退主目录。新增 4 个单测（全部 tempdir）。
3. 效果：ZCode 的「本地技能」= 184（1 个自有 + 共享 184，去重）；codex / opencode / minimax_code / deepseek_harness / gitlab_duo 等同样配了 `.agents/skills` 的适配器在「本地技能」页也会列出共享根技能。ZCode 自带的 bundled / 插件技能（dynamic-workflows、visualize、computer-use、xlsx…，打包在 app 内）不在扫描范围，那部分不纳管。

### M9 — 项目级说明文件（AGENTS.md）+ 边栏计数一致（2026-12-24）

1. **项目详情里显示项目级 AGENTS.md**（`commands/projects.rs` + `views/ProjectDetail.tsx`）：
   - 新命令 `get_project_instruction_files(project_id) -> Vec<ProjectInstructionFileDto>`、`get_project_instruction_document(project_id, rel_path) -> ProjectInstructionDocumentDto`（都有 `*_internal` 便于测试，已在 `lib.rs` 注册）。
   - 扫描范围：项目根 `AGENTS.md / AGENTS.override.md / CLAUDE.md / GEMINI.md`；`.agents/` 的 `AGENTS.md / CLAUDE.md`（scope=`root`）；每个 agent 目录（= `project_relative_skills_dir` 的父目录，如 `.claude` / `.codex` / `.zcode` / `.codeartsdoer` / `.gemini`，全部由适配器推导）下的 `AGENTS.md / CLAUDE.md / GEMINI.md`（scope=`agent`，带 key + 显示名）。只认普通文件、断链跳过、不递归、按 `rel_path` 排序去重。
   - 读取走 `ensure_safe_skill_relative_path` + `ensure_dir_within_root` + 文件名白名单（大小写不敏感）+ 目录必须是上面那几种 + 符号链接不得指到项目外；越权/越界 → `invalid_input`，缺文件 → `not_found`。
   - 前端：`ProjectDetail` 页头下方「项目说明文件」面板（没有文件就整块不渲染），每行 rel_path + 作用域徽标 + 大小 + 修改时间，点开用 `DetailSheet` + `SkillMarkdown` 只读看内容；restore/切项目有 request-id 守卫；i18n `project.instructions.*` 中英；`ProjectDetail.test.tsx` +2 用例。
2. **边栏技能数和详情页一致**（`src/lib/agentSkillCounts.ts` 新增 + `Sidebar.tsx` / `WorkspaceView.tsx`）：之前边栏只数「受管的 targets」（ZCode 显示 1），详情页是磁盘扫描（184）。现在两处共用同一个 hook 扫一遍（模块级缓存，`managedSkills` 变化才重扫），扫描失败的 agent 回退到受管数；总览页原来的私有扫描 effect 删掉改用它。
3. 验证：`cargo check`、`cargo test --release --lib projects` 46 passed（新增 3 个；`cfg(unix)` 那个在 Windows 不编译）、CLI 46 passed、`npm run build`、eslint 0、`check-ui-spec` 134 files passed、`check-i18n` zh 0 missing、`vitest run` 215 passed。注意：`projects` 模块里既有的 `remove_workspace_skill_target_removes_directory_symlink_without_touching_target` 在本机失败（创建符号链接需要管理员/开发者模式，code 1314），与本次无关。
