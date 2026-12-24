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

- M2：MCP 管理子系统（`core/mcp_catalog.rs` + `core/mcp_apply.rs` + CLI `mcp list/show/enable/disable/apply`），覆盖 Claude/ZCode/Antigravity JSON 与 Codex TOML 的 `enabled` 开关 + aih 托管块；catalog 初始数据来自 `D:\AIwork\ai-hub\catalog\mcp.servers.json`。
- M3：套件 `children` 整体显示（库内 `ckw-design`、`patent-disclosure-skill` 已由库层面算 1 个技能，再在 UI/CLI 里列子技能）。
- M4：把 `aih` 的中文分类/说明导入 `tags` / `note`；项目级自动发现（扫描未登记项目）。
- M5：可选——把 `cline`（共享 `~/.agents/skills`）在显示层改名为"共享 .agents/skills"；插件只读登记页。

## 原则

- 每次改动小而可回上游：`tool_adapters` 检测修正、豆包适配器是通用能力，可拆成两个 upstream PR。
- 不修改上游的库格式/数据库结构；新增数据只走已有 catalog（JSON）与设置项。
- 在 fork 稳定前，`D:\AIwork\ai-hub\vendor\skills-manager\skills-manager-cli.exe` 原版保持不动。
