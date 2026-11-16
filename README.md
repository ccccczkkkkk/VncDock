# DeskLink

Local desktop connection manager built with Tauri 2, React, TypeScript and Rust. It manages SSH tunnels and launches the existing TigerVNC Viewer in a separate window. No cloud account, telemetry or synchronization.

## Run the Windows preview

Open `outputs/DeskLink.exe`. Windows WebView2 and a separately installed TigerVNC Viewer are required. The initial profile is Hayashi Lab (`hayashilab@100.71.196.18`), using the existing Ubuntu X11 desktop. No credentials are included.

1. Check the detected TigerVNC path in Settings. The original executable is used so its Windows DPI compatibility setting is preserved.
2. Click Connect, inspect the SSH host fingerprint, then enter SSH and optional VNC passwords.
3. Select “save to system credential store” to enable one-click connections next time. Passwords are never placed in connection JSON, logs or process arguments.
4. Close the Viewer to release the tunnel, or disconnect from the card. Remote applications continue running.

When migrating from the previous manual commands, stop the old foreground x11vnc process with Ctrl+C before connecting through DeskLink. This stops sharing, not the Ubuntu desktop. DeskLink can then start its own background instance. Existing working VNC servers are otherwise reused without being terminated or reconfigured.

## Features

- Machine cards, groups, search, add/edit/duplicate/delete.
- SSH password or private-key authentication, pinned SHA-256 host fingerprints.
- SSH local forwarding on dynamically allocated loopback ports; multiple simultaneous machines.
- Direct VNC for an already configured server (for example Windows over a VPN).
- Optional on-demand x11vnc startup on Linux using a transient user systemd service.
- Native OS credential storage through keyring; remember/delete credentials per machine.
- Optional protected temporary TigerVNC password file, cleaned up when the Viewer exits.
- Connection states and in-memory diagnostic history; explicit exit confirmation when connections remain open.
- JSON export/import of machine configuration only. Imported profiles receive fresh IDs; credentials and host trust are not imported.

## Scope and limits

- Windows x64 is the first built/tested platform. The platform abstractions support later macOS/Linux builds, but those targets have not been validated in this release.
- Requires an existing logged-in X11 desktop for x11vnc. Does not create a desktop, unlock a machine, change GDM, configure auto-login, prevent sleep or survive a host reboot without a desktop login.
- The remote startup command creates `desklink-vnc-<port>.service` with `systemd-run --user`, `-localhost`, `-forever`, and `-shared`; no sudo and no package installation. It prefers DISPLAY/XAUTHORITY from the user systemd environment and falls back to profile settings. The unit is stopped with the graphical session and is not enabled for boot.
- The SSH mode verifies the RFB banner before launching Viewer. “Viewer opened” means the process was launched; VNC authentication happens in TigerVNC and cannot be conclusively tracked by this manager.
- Conventional VNC password auto-fill supports 1–8 ASCII bytes. Leave it empty for Viewer-side entry of other authentication types. The legacy file format is reversible, so only OS keyring storage is persistent; a private temporary directory is used for hand-off. An OS/process crash can leave a protected temporary file behind.
- No keyboard-interactive MFA, proxy/jump-host chains, RDP, tray persistence or automatic reconnect in this version. Close confirmation prevents accidental disconnection. The user can reconnect after a network failure.
- Config export omits secrets but may include private hostnames, IP addresses and paths. Handle exported files accordingly.

## Local data

Tauri's application configuration directory (`local.desklink.app`) holds `connections.json`. The Settings screen shows the exact path. Credentials are stored under the service name `local.desklink.app`, keyed by machine ID and credential type. Removing a profile also removes its credentials. Changing host/user/auth mode/private key invalidates stored credentials.

The environment variable `DESKLINK_DATA_DIR` can redirect configuration into an isolated test directory. Browser preview uses in-memory sample data and cannot perform connections or access credentials.

## Development

Prerequisites: Node.js, Rust stable, platform Tauri prerequisites (on Windows, MSVC C++ Build Tools and WebView2).

```powershell
npm ci
npm run tauri dev
npm run tauri build -- --no-bundle
```

For this workspace, `scripts/build.ps1` locates the project-local Rust installation under `work/`. A development-only loopback registry adapter in `work/` was used to work around sandbox Schannel credentials. It fetches public crates using Node HTTPS with normal certificate verification; it is not part of the application, generated executable, or normal build prerequisites.

```powershell
npm test
npm run build
cargo test --release --manifest-path src-tauri/Cargo.toml
```

Ignored integration tests can be run explicitly to test native keyring/temp-file permissions and a read-only handshake against the configured lab host:

```powershell
cargo test --release --manifest-path src-tauri/Cargo.toml os_keyring_roundtrip -- --ignored
cargo test --release --manifest-path src-tauri/Cargo.toml private_password_file_lifecycle -- --ignored
cargo test --release --manifest-path src-tauri/Cargo.toml live_host_handshake -- --ignored --nocapture
```

These tests never require or contain the user's passwords. The SSH integration fixture exercises an actual local SSH server, wrong-password rejection, fingerprint mismatch before credential transmission, RFB validation and bidirectional channel traffic.

## Source layout

- `src/App.tsx`, `src/style.css`: application UI.
- `src/model.ts`: frontend types and validation.
- `src-tauri/src/main.rs`: Tauri commands and state.
- `src-tauri/src/connection.rs`: SSH verification/authentication, remote startup and session lifecycle.
- `src-tauri/src/store.rs`: configuration, OS keyring and Viewer discovery.
- `src-tauri/src/vnc.rs`: protected temporary password hand-off and RFB banner validation.

TigerVNC is an external dependency, not bundled or modified by this project.
