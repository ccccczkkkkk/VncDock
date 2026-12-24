# VncDock

English | [简体中文](README.zh-CN.md)

A lightweight, local-first remote desktop manager for **LAN / Tailscale** environments. Connect across Windows, macOS, and Linux without cloud accounts or relay servers.

## Highlights

- **Built-in Native H.264 Streaming (`feat/h264-native`, `v0.6.0-alpha.1`)**: Zero external TigerVNC required in native mode — uses an embedded `openh264` host encoder (direct TCP or over SSH tunnel) and an in-app **WebCodecs `VideoDecoder`** canvas viewer with 100% / fit scaling, fullscreen, and full mouse/keyboard input. Legacy VNC modes remain fully supported.
- **Zero-friction Linux access**: Connect over SSH with automatic desktop detection (X11 / Wayland), one-click remote `x11vnc`/`wayvnc` installation, and ephemeral one-time VNC passwords.
- **Built-in Windows Host**: Windows builds include both an embedded TigerVNC Viewer and a built-in Rust VNC Server — double-click `VncDock.exe` to control others or share your own screen.
- **Native macOS & Linux Host**: Reuses macOS Screen Sharing and Linux X11/Wayland VNC servers with random or fixed passwords.
- **Local-first security**: Machine configs stay in local JSON; credentials live in your OS keychain (Windows Credential Manager / macOS Keychain / Linux Secret Service).

## Quick Start

Both machines only need to reach each other over **LAN** or a virtual network like **Tailscale** / **ZeroTier**.

| Direction | Recommended Mode | What You Need |
| :--- | :--- | :--- |
| **Windows / macOS → Linux** | **SSH + Auto-start** | Linux has SSH enabled and an active desktop session. Missing `x11vnc`/`wayvnc` can be installed in one click from the card. |
| **macOS / Linux / Windows → Windows** | **VNC Direct** | Open **Local Host** in VncDock on Windows and click **Start** (uses built-in VNC server, no extra software required). |
| **Windows / Linux / macOS → macOS** | **VNC Direct** | Enable **System Settings → General → Sharing → Screen Sharing** on macOS and set a VNC password. |

> **Tip**: On the host machine, click **Copy Connection Config** in **Local Host**, then click **Paste Import** on the client machine to add it in seconds.

## Architecture

```
┌──────────────────────────────────────────────────────────┐
│  VncDock (Tauri v2 + React UI)                           │
│  Machine Cards · Local Host Panel · Paste Import         │
├──────────────────────────────────────────────────────────┤
│  Rust Core                                               │
│  • SSH Tunnel & Remote Orchestrator (russh)              │
│  • RFB Pre-Auth Check & Embedded TigerVNC Viewer         │
│  • Local Host Manager:                                   │
│      Windows → Built-in RFB 3.8 Server (GDI + SendInput) │
│      Linux   → x11vnc / wayvnc / grdctl / krfb           │
│      macOS   → Native Screen Sharing status check        │
│  • OS Keychain Storage (keyring)                         │
└──────────────────────────────────────────────────────────┘
```

## Development & Build

Requires **Node.js 20+** and **Rust (stable)**.

### Prerequisites

- **Windows** (PowerShell, requires C++ Build Tools & WebView2):
  ```powershell
  winget install OpenJS.NodeJS.LTS Rustlang.Rustup Microsoft.VisualStudio.2022.BuildTools
  ```
- **macOS**:
  ```bash
  xcode-select --install
  brew install node
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
  source "$HOME/.cargo/env"
  ```
- **Linux (Ubuntu / Debian)**:
  ```bash
  sudo apt-get update && sudo apt-get install -y \
    libwebkit2gtk-4.1-dev build-essential curl wget file \
    libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
  source "$HOME/.cargo/env"
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
  ```

### Build & Test

```bash
# Tests & frontend build
npm install
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

- **Windows** (embeds local `vncviewer.exe` if found and archives to `outputs/v<version>/VncDock.exe`):
  ```powershell
  .\scripts\build.ps1          # Release
  .\scripts\build.ps1 -Dev     # Dev window
  ```
- **macOS / Linux**:
  ```bash
  ./scripts/build.sh           # Release
  ./scripts/build.sh --dev     # Dev window
  ```
- **Testing `feat/h264-native` locally (Windows / macOS / Linux)**:
  1. Run `.\scripts\build.ps1 -Dev` (Windows) or `./scripts/build.sh --dev` (macOS / Linux) — or omit `-Dev`/`--dev` to build release binaries into `outputs/v<version>/`.
  2. On the host machine, open **Local Host**, select **H.264 Native Stream**, and click **Start**.
  3. On the client machine, add a machine with **H.264 Direct** (or **SSH + H.264**) and click **Connect** to open the in-app WebCodecs viewer directly.
- **Multi-platform CI**: Pushing a `v*` tag triggers [`.github/workflows/release.yml`](.github/workflows/release.yml) to build Windows, macOS, and Linux artifacts automatically.

## License

Licensed under **GPL-2.0-or-later** (aligned with TigerVNC and x11vnc).
