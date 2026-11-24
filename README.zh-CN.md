# VncDock

[English](README.md)

**VncDock** 是一款基于 Tauri 2、React、TypeScript 与 Rust 构建的轻量级本地远程桌面连接管理器与本机被控端工具。专为局域网（LAN）与 Tailscale 自用场景设计，负责管理 SSH 隧道、拉起独立 TigerVNC Viewer 窗口以及管理本机共享——无云端账号、无中继服务器、无遥测数据。

## 核心特性

- **中英双语界面（简体中文 / English）**：自动识别系统语言，并可在侧边栏底部或设置页一键实时切换。
- **主控 + 本机被控双模式（Windows / macOS / Linux）**：
  - **主控端**：卡片式机器管理、分组与搜索，支持「粘贴导入」（兼容 `vncdock://`、JSON 片段及 `IP:端口` 简写）。
  - **本机被控（Local Host）**：一键通过局域网或 Tailscale 共享本机桌面。默认每次启动生成 8 位随机 ASCII 临时密码，也可选用保存在系统密钥链中的固定密码。
    - **Windows**：自动发现并启停本地 TigerVNC（`winvnc4.exe`）或 TightVNC（`tvnserver.exe`），通过受保护的临时密码文件交接，退出时干净清理进程。
    - **Linux**：自动识别 `XDG_SESSION_TYPE`（X11 / Wayland）及桌面环境（GNOME、wlroots/Sway/Hyprland、KDE），管理 `x11vnc`、`wayvnc`、`grdctl` 或 `krfb`，支持一键本机安装（`apt-get` / `dnf` / `pacman`）。
    - **macOS**：自动检测本机「屏幕共享」端口状态并提供清晰的手工开启指引（不会擅自弹出系统设置窗口）。
- **Linux X11 / Wayland 远端自动拉起与一键安装**：通过 SSH 连接 Linux 时，自动识别远端会话类型并按需启动 `x11vnc`、`grdctl`（GNOME）、`wayvnc`（wlroots）或 `krfb`（KDE）；若远端缺少必要组件，界面提供内联「一键安装」按钮。
- **单文件内嵌 TigerVNC**：在 Windows（及可选 macOS/Linux）构建时，可通过 `VNCDOCK_EMBED_VIEWER` 将 `vncviewer` 直接内嵌进 `VncDock` 可执行文件，实现开箱即用、无需单独安装 TigerVNC Viewer。
- **默认安全**：
  - 支持 SSH 密码或私钥认证，固定 SHA-256 主机指纹校验。
  - 动态回环端口本地转发，支持多台机器同时在线。
  - 凭据统一存入操作系统原生密钥链（服务名 `local.vncdock.app`），绝不写入 `connections.json`、日志或进程命令行参数。
  - 受保护的临时 TigerVNC 密码文件在 Viewer 关闭后自动清理。

## 快速开始

1. 下载对应平台的发行版可执行文件（或使用 `.\scripts\build.ps1` / `./scripts/build.sh` 本地构建）。
2. 启动 **VncDock**。若使用内嵌 TigerVNC 的单文件版本，无需额外配置即可直接使用；否则可在「设置」中检查自动发现的 TigerVNC 路径。
3. 点击「添加机器」（或点击「粘贴导入」导入 `vncdock://` 链接 / `IP:端口`），随后点击「连接」。
4. 首次连接核对 SSH 主机指纹并输入凭据；勾选「保存到系统凭据库」后下次即可一键直连。
5. 如需让其他设备连接本机，在左侧栏切换至「本机被控」，设置端口（默认 `5900`）并启动共享，点击「复制连接配置」即可在另一台设备上粘贴导入。

## 内嵌与便携 TigerVNC

- **单文件内嵌构建**：将 `vncviewer.exe`（Windows）或 `vncviewer`（macOS/Linux）放入 `src-tauri/vendor/tigervnc/`，或在构建前设置环境变量 `VNCDOCK_EMBED_VIEWER=/path/to/vncviewer`。`scripts/build.ps1` 也会自动检测本机 `Program Files`、`Downloads`、`Desktop` 中的 `vncviewer.exe`。
- **便携目录优先发现**：运行时优先检测可执行文件同级的 `vendor/tigervnc/` 目录，其次再回退至系统安装路径与 `PATH`。
- `src-tauri/vendor/` 已加入 `.gitignore`，大体积二进制不会被提交至仓库。

## 适用范围与限制

- 面向手动填写的局域网 / Tailscale 地址（不自动探测 Tailscale IP、不做云端同步、不自动打开系统设置）。
- Linux 的 `x11vnc` / `wayvnc` 需要远端或本机已有已登录的图形桌面会话，不会创建无头桌面或解锁锁屏。
- 传统 VNC 自动填密支持 1–8 位 ASCII 字符；其他认证方式可留空并在 Viewer 窗口中输入。
- 配置文件保存在 Tauri 应用配置目录（`local.vncdock.app/connections.json`）。可通过环境变量 `VNCDOCK_DATA_DIR` 指定独立测试目录。

## 开发与构建

### 环境要求

- **Node.js** 20+
- **Rust** stable 工具链
- **Tauri 2 平台依赖**：
  - **Windows**：MSVC C++ Build Tools + WebView2
  - **macOS**：Xcode Command Line Tools
  - **Linux (Debian/Ubuntu)**：`libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev`

### 构建命令

**Windows (PowerShell)：**

```powershell
npm ci
.\scripts\build.ps1 -Dev     # 开发模式
.\scripts\build.ps1          # 发布构建 -> outputs\v0.5.2\VncDock.exe
```

**macOS / Linux：**

```bash
npm ci
./scripts/build.sh --dev     # 开发模式
./scripts/build.sh           # 发布构建 -> outputs/v0.5.2/
```

### 测试与验证

```bash
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

## 目录结构

- `src/`：React + TypeScript 前端源码（`App.tsx`、`i18n.ts`、`model.ts`、`api.ts`、`components/`）。
- `src-tauri/src/`：Rust 后端源码（`main.rs`、`host.rs`、`connection.rs`、`store.rs`、`vnc.rs`、`model.rs`）。
- `scripts/build.ps1`、`scripts/build.sh`：跨平台开发与发布归档脚本。
- `.github/workflows/release.yml`：GitHub Actions 多平台（Windows / macOS / Linux）自动发布工作流。
