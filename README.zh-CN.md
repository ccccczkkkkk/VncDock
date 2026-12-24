# VncDock

[English](README.md) | 简体中文

面向 **局域网 / Tailscale** 自用场景的轻量本地远程桌面工具。无需云端账号或中继服务器，支持 Windows、macOS、Linux 跨平台互连。

## 核心特性

- **内置原生 H.264 流模式（`feat/h264-native`，`v0.6.0-alpha.1`）**：原生模式下无需外部 TigerVNC——服务端内置 `openh264` 编码器（支持直连或 SSH 隧道），客户端在应用内通过浏览器原生 **WebCodecs `VideoDecoder`** 直接解码渲染，支持 100% / 适应窗口缩放、全屏与完整键鼠控制；传统 VNC 模式继续保留兼容。
- **Linux 无感接回桌面**：通过 SSH 自动识别 X11 / Wayland，缺 `x11vnc`/`wayvnc` 时支持界面一键安装，默认使用一次性临时 VNC 密码，无需记忆两套密码。
- **Windows 开箱双向可用**：单文件 `VncDock.exe` 同时内嵌 TigerVNC 客户端与纯 Rust 轻量 Windows VNC 服务端，无需额外安装第三方软件即可控制别人或共享本机屏幕。
- **复用 macOS / Linux 原生被控**：支持 macOS 原生屏幕共享与 Linux X11/Wayland 托管，默认随机密码，也可勾选固定密码。
- **本地优先存储**：机器配置保存在本机，所有密码存入操作系统凭据库，不上传云端。

## 使用方式

前提：两台电脑在**同一局域网**内，或已通过 **Tailscale / ZeroTier** 互通。

| 连接方向 | 推荐模式 | 准备条件 |
| :--- | :--- | :--- |
| **Windows / macOS → Linux** | **SSH 隧道 + 自动启动** | Linux 开启 SSH 并已登录图形桌面；若未装 `x11vnc`/`wayvnc`，连接时在卡片上点「一键安装」即可。 |
| **macOS / Linux / Windows → Windows** | **VNC 直连** | 在被控 Windows 的 VncDock「本机被控」中点击开启（内置服务端，无需额外安装）。 |
| **Windows / Linux / macOS → macOS** | **VNC 直连** | 在 macOS「系统设置 → 通用 → 共享 → 屏幕共享」中手动开启并设置 VNC 密码。 |

> **快捷配对**：在被控端点击 **「复制连接配置」**，在控制端点击 **「粘贴导入」** 即可快速填好地址与端口。

## 大体架构

```
┌──────────────────────────────────────────────────────────┐
│  VncDock 前端界面（Tauri v2 + React）                    │
│  机器卡片 · 本机被控面板 · 粘贴快速导入                  │
├──────────────────────────────────────────────────────────┤
│  Rust 后端核心                                           │
│  • SSH 隧道与远端编排（russh）                           │
│  • RFB 密码前置校验 + 内嵌 TigerVNC Viewer 自动释放      │
│  • 跨平台本机被控：                                      │
│      Windows → 内置轻量 RFB 3.8 服务端（GDI + SendInput）│
│      Linux   → x11vnc / wayvnc / grdctl / krfb           │
│      macOS   → 检测原生屏幕共享状态                      │
│  • 系统凭据库（keyring）                                 │
└──────────────────────────────────────────────────────────┘
```

## 开发与构建

环境依赖：**Node.js 20+** 与 **Rust（stable）**。

### 三端环境安装

- **Windows**（PowerShell，需安装 C++ 生成工具；Win10/11 已自带 WebView2）：
  ```powershell
  winget install OpenJS.NodeJS.LTS Rustlang.Rustup Microsoft.VisualStudio.2022.BuildTools
  ```
- **macOS**：
  ```bash
  xcode-select --install
  brew install node
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
  source "$HOME/.cargo/env"
  ```
- **Linux（Ubuntu / Debian）**：
  ```bash
  sudo apt-get update && sudo apt-get install -y \
    libwebkit2gtk-4.1-dev build-essential curl wget file \
    libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
  source "$HOME/.cargo/env"
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
  ```

### 测试与构建

```bash
# 测试与前端构建
npm install
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

- **Windows**（若本机存在 `vncviewer.exe` 会自动内嵌并归档至 `outputs\v<version>\VncDock.exe`）：
  ```powershell
  .\scripts\build.ps1          # 构建发布版
  .\scripts\build.ps1 -Dev     # 启动开发窗口
  ```
- **macOS / Linux**：
  ```bash
  ./scripts/build.sh           # 构建发布版
  ./scripts/build.sh --dev     # 启动开发窗口
  ```
- **本地测试 `feat/h264-native`（Windows / macOS / Linux）**：
  1. 在 Windows 运行 `.\scripts\build.ps1 -Dev` 或在 macOS / Linux 运行 `./scripts/build.sh --dev`（去掉 `-Dev`/`--dev` 可构建发布版至 `outputs/v<version>/`）。
  2. 在被控端打开 **「本机被控」**，选择 **H.264 原生流** 并点击开启。
  3. 在控制端添加机器并选择 **H.264 直连**（或 **SSH 隧道 + H.264**），点击连接即可在应用内直接打开 WebCodecs 画面窗口。
- **三端自动构建**：推送 `v*` 标签会自动触发 [`.github/workflows/release.yml`](.github/workflows/release.yml) 并行构建 Windows、macOS 与 Linux 产物。

## 开源许可

本项目采用 **GPL-2.0-or-later** 开源协议（与 TigerVNC、x11vnc 保持一致）。
