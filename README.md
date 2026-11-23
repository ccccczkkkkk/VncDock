# DeskLink

Local remote desktop connection manager and local host controller built with Tauri 2, React, TypeScript and Rust. Designed for private LAN and Tailscale self-use: it manages SSH tunnels, launches TigerVNC Viewer in a separate window, and lets you share the current machine locally without cloud accounts, telemetry or synchronization.

## What's New in v0.5.0

- **Client + Local Host Mode (Windows / macOS / Linux)**: Switch between managing remote machines and sharing the local desktop. Local host mode defaults to an ephemeral random 8-character ASCII password per session, with an optional fixed password stored in the OS keyring.
  - **Windows**: Starts/stops a local TigerVNC (`winvnc4.exe`) or TightVNC (`tvnserver.exe`) server with a protected temporary password file and clean shutdown on stop or app exit.
  - **Linux**: Auto-detects `XDG_SESSION_TYPE` (X11 vs Wayland) and desktop environment (GNOME, wlroots/Sway/Hyprland, KDE) to manage `x11vnc`, `wayvnc`, `grdctl`, or `krfb`, with one-click local installation via `apt-get`, `dnf`, or `pacman`.
  - **macOS**: Probes local Screen Sharing availability on the configured port and provides concise manual setup guidance (never auto-opens System Settings).
- **Linux X11 / Wayland Remote Auto-Detection & One-Click Install**: Remote SSH startup automatically detects X11 vs Wayland and selects `x11vnc`, `grdctl` (GNOME), `wayvnc` (wlroots), or `krfb` (KDE). When a required VNC tool is missing on the remote Linux host, the UI offers inline one-click installation over SSH (`apt-get` / `dnf` / `pacman`).
- **Portable TigerVNC Bundling**: DeskLink discovers `vendor/tigervnc/` adjacent to its executable first before falling back to system installations. Release builds can bundle portable TigerVNC binaries so `outputs/v<version>/` is self-contained.

## Quick Start (Windows)

Open `outputs/v0.5.0/DeskLink.exe`. Windows WebView2 is required. If TigerVNC binaries were bundled under `outputs/v0.5.0/vendor/tigervnc/`, no separate TigerVNC installation is needed; otherwise DeskLink falls back to your installed TigerVNC Viewer.

1. Check the detected TigerVNC path in **Settings** (portable `vendor/tigervnc/` is prioritized automatically).
2. Click **Connect** on a machine card, verify the SSH host fingerprint, then enter SSH and optional VNC passwords.
3. Select **Save to system credential store** for one-click reconnection next time. Passwords are never stored in `connections.json`, logs, or process arguments.
4. Close the Viewer window to release the tunnel, or click **Disconnect** on the card.
5. To share this machine over LAN or Tailscale, open **Local Host** mode, choose a port (default `5900`), and start sharing with the generated session password (or switch to a saved fixed password).

## Features

- Machine cards, groups, search, add/edit/duplicate/delete.
- SSH password or private-key authentication with pinned SHA-256 host fingerprints.
- SSH local forwarding on dynamically allocated loopback ports; multiple simultaneous sessions.
- Direct VNC mode for already configured servers (e.g. Windows/macOS hosts over LAN or Tailscale).
- On-demand Linux remote VNC startup with X11/Wayland auto-detection (`x11vnc`, `wayvnc`, `grdctl`, `krfb`) and one-click remote install when missing.
- Cross-platform local Host mode with random session passwords by default and optional OS-keyring fixed passwords.
- Native OS credential storage via `keyring` and protected temporary TigerVNC password files cleaned up on exit.
- Connection states, in-memory diagnostic history, and explicit exit confirmation when sessions or local host are active.
- JSON export/import of machine profiles only (credentials and host trust are never exported).

## Portable TigerVNC Bundling

To create a self-contained portable release folder:

1. Place your platform TigerVNC binaries (e.g. `vncviewer.exe`, `winvnc4.exe` / `tvnserver.exe`, and any required DLLs on Windows; or `vncviewer` on macOS/Linux) in `src-tauri/vendor/tigervnc/`. This directory is git-ignored.
2. Run the platform build script:
   - **Windows**: `.\scripts\build.ps1`
     - Copies `DeskLink.exe` to `outputs\v<version>\DeskLink.exe`.
     - Copies binaries from `src-tauri\vendor\tigervnc\` first, then falls back to local `Program Files\TigerVNC\` / `TightVNC\` installations if present, into `outputs\v<version>\vendor\tigervnc\`.
     - Generates `outputs\v<version>\SHA256SUMS.txt` covering `DeskLink.exe` and all bundled TigerVNC files.
   - **macOS / Linux**: `./scripts/build.sh`
     - Builds release artifacts into `outputs/v<version>/`, copies `src-tauri/vendor/tigervnc/` if present, and generates `SHA256SUMS.txt`.

Previous version directories under `outputs/` are preserved and never overwritten.

## Scope and Limits

- Designed for manual LAN / Tailscale host addresses (no automatic Tailscale IP discovery, no cloud relay, no auto-opening OS settings).
- Requires an active logged-in desktop session for `x11vnc` / `wayvnc`. Does not create a headless desktop, unlock a screen, or survive a reboot without graphical login.
- Conventional VNC password auto-fill supports 1–8 ASCII bytes. Leave it empty for Viewer-side entry of other authentication types.
- No keyboard-interactive MFA, proxy/jump-host chains, RDP, tray persistence, or automatic reconnect in this version.

## Local Data

Tauri's application configuration directory (`local.desklink.app`) stores `connections.json`. Credentials are stored in the OS keyring under service `local.desklink.app` (including `"local-host":"vnc"` when a fixed local host password is enabled). Set `DESKLINK_DATA_DIR` to redirect configuration for isolated testing.

## Development & Build

Prerequisites: Node.js, Rust stable, and Tauri 2 system prerequisites (Windows: MSVC C++ Build Tools + WebView2; macOS: Xcode Command Line Tools; Linux: `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`).

### Windows

```powershell
npm ci
.\scripts\build.ps1 -Dev     # Development mode
.\scripts\build.ps1          # Release build -> outputs\v0.5.0\
```

### macOS / Linux

```bash
npm ci
./scripts/build.sh --dev     # Development mode
./scripts/build.sh           # Release build -> outputs/v0.5.0/
```

### Tests

```powershell
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

Ignored integration tests (native keyring, temp-file permissions, live host handshake):

```powershell
cargo test --release --manifest-path src-tauri/Cargo.toml os_keyring_roundtrip -- --ignored
cargo test --release --manifest-path src-tauri/Cargo.toml private_password_file_lifecycle -- --ignored
cargo test --release --manifest-path src-tauri/Cargo.toml live_host_handshake -- --ignored --nocapture
```

## Source Layout

- `src/App.tsx`, `src/style.css`, `src/components/`: React UI (machine cards, local host panel, settings, dialogs).
- `src/model.ts`, `src/api.ts`: frontend types, validation, and Tauri IPC bindings.
- `src-tauri/src/main.rs`: Tauri commands, application state, and lifecycle hooks.
- `src-tauri/src/host.rs`: cross-platform local Host service (Windows/macOS/Linux).
- `src-tauri/src/connection.rs`: SSH verification/authentication, X11/Wayland remote startup, one-click install, and session lifecycle.
- `src-tauri/src/store.rs`: configuration persistence, OS keyring, and portable/system TigerVNC discovery.
- `src-tauri/src/vnc.rs`: random password generation, protected temporary password hand-off, and RFB banner validation.
- `scripts/build.ps1`, `scripts/build.sh`: cross-platform dev/release build and portable TigerVNC archiving scripts.
