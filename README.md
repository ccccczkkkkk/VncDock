# VncDock

[简体中文](README.zh-CN.md)

**VncDock** is a lightweight, local-first remote desktop connection manager and local host controller built with Tauri 2, React, TypeScript, and Rust. Designed for private LAN and Tailscale self-use, it manages SSH tunnels, launches TigerVNC Viewer in a dedicated window, and shares your local desktop—with zero cloud accounts, relay servers, or telemetry.

## Highlights

- **Bilingual UI (English / 简体中文)**: Auto-detects system language with instant switching from the sidebar or Settings.
- **Client & Local Host Mode (Windows / macOS / Linux)**:
  - **Client**: Organize machines with cards, groups, search, and quick paste-import (`vncdock://`, JSON snippet, or `host:port`).
  - **Local Host**: Share the current machine over LAN or Tailscale. Defaults to a fresh random 8-character ASCII password per session, with an optional fixed password stored in the OS keyring.
    - **Windows**: Starts and stops a local TigerVNC (`winvnc4.exe`) or TightVNC (`tvnserver.exe`) server cleanly with a protected temporary password file.
    - **Linux**: Auto-detects `XDG_SESSION_TYPE` (X11 vs Wayland) and desktop environment (GNOME, wlroots/Sway/Hyprland, KDE) to manage `x11vnc`, `wayvnc`, `grdctl`, or `krfb`, with one-click local installation (`apt-get`, `dnf`, `pacman`).
    - **macOS**: Probes local Screen Sharing availability on the configured port and provides clear manual setup instructions without auto-opening System Settings.
- **Linux X11 & Wayland Remote Auto-Start**: Over SSH, VncDock detects X11 vs Wayland and automatically starts `x11vnc`, `grdctl` (GNOME), `wayvnc` (wlroots), or `krfb` (KDE). If the required server tool is missing on the remote machine, VncDock offers inline one-click installation over SSH.
- **Single-File Embedded TigerVNC**: On Windows (and optionally macOS/Linux), `build.ps1` / `build.sh` can embed `vncviewer` directly into the `VncDock` binary via `VNCDOCK_EMBED_VIEWER`, eliminating the need for a separate TigerVNC Viewer installation.
- **Security by Default**:
  - SSH password or private-key authentication with pinned SHA-256 host fingerprints.
  - Dynamic loopback port forwarding; multiple simultaneous sessions.
  - Native OS keyring storage (`local.vncdock.app`); passwords are never written to `connections.json`, logs, or command-line arguments.
  - Protected temporary TigerVNC password files cleaned up automatically on Viewer exit.

## Quick Start

1. Download the release binary for your platform (or build it locally with `.\scripts\build.ps1` / `./scripts/build.sh`).
2. Launch **VncDock**. If built with an embedded TigerVNC Viewer, no extra viewer setup is required; otherwise check the detected TigerVNC path in **Settings**.
3. Click **Add Machine** (or **Paste Import** to import a `vncdock://` URI or `IP:port` snippet), then click **Connect**.
4. Verify the SSH host fingerprint on first connection and enter your credentials. Enable **Save to system credential store** for one-click reconnection next time.
5. To share the current computer, open **Local Host** in the sidebar, pick a port (default `5900`), and click **Start Sharing**. Copy the generated connection snippet to import on another machine.

## Embedded / Portable TigerVNC

- **Embedded single-file build**: Place `vncviewer.exe` (Windows) or `vncviewer` (macOS/Linux) in `src-tauri/vendor/tigervnc/`, or set `VNCDOCK_EMBED_VIEWER=/path/to/vncviewer` before running the build script. `scripts/build.ps1` also auto-detects local TigerVNC installations in `Program Files`, `Downloads`, or `Desktop`.
- **Portable side-by-side discovery**: At runtime, VncDock checks `<exe_dir>/vendor/tigervnc/` and `<exe_dir>/` first before falling back to system installations and `PATH`.
- `src-tauri/vendor/` is git-ignored so large binaries are never committed.

## Scope & Limits

- Built for direct LAN / Tailscale host addresses (no automatic Tailscale IP discovery, no cloud sync, no auto-opening OS settings).
- Linux `x11vnc` / `wayvnc` requires an active logged-in desktop session; VncDock does not create headless sessions or unlock screens.
- Standard VNC password auto-fill supports 1–8 ASCII characters; leave blank for Viewer-side authentication prompts.
- Configuration is stored in the OS Tauri app config directory (`local.vncdock.app/connections.json`). Set `VNCDOCK_DATA_DIR` to use an isolated config directory for testing.

## Development & Build

### Prerequisites

- **Node.js** 20+
- **Rust** stable toolchain
- **Tauri 2 platform dependencies**:
  - **Windows**: MSVC C++ Build Tools + WebView2
  - **macOS**: Xcode Command Line Tools
  - **Linux (Debian/Ubuntu)**: `libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev`

### Build Commands

**Windows (PowerShell):**

```powershell
npm ci
.\scripts\build.ps1 -Dev     # Development mode
.\scripts\build.ps1          # Release build -> outputs\v0.5.2\VncDock.exe
```

**macOS / Linux:**

```bash
npm ci
./scripts/build.sh --dev     # Development mode
./scripts/build.sh           # Release build -> outputs/v0.5.2/
```

### Verification & Tests

```bash
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

## Project Layout

- `src/`: React + TypeScript frontend (`App.tsx`, `i18n.ts`, `model.ts`, `api.ts`, `components/`).
- `src-tauri/src/`: Rust backend (`main.rs`, `host.rs`, `connection.rs`, `store.rs`, `vnc.rs`, `model.rs`).
- `scripts/build.ps1`, `scripts/build.sh`: Cross-platform dev/release build and archiving scripts.
- `.github/workflows/release.yml`: Multi-platform GitHub Actions release workflow (Windows, macOS, Linux).
