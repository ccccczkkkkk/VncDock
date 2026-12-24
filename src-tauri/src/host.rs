use crate::{
    connection, i18n,
    model::{HostConfig, HostStatus},
    store, vnc,
};
#[cfg(not(target_os = "macos"))]
use std::process::{Command, Stdio};
use std::{path::Path, process::Child, sync::Mutex, time::Duration};
use zeroize::Zeroizing;

#[derive(Default)]
#[allow(dead_code)]
struct HostRuntime {
    running: bool,
    port: u16,
    backend: String,
    current_password: Option<Zeroizing<String>>,
    child: Option<Child>,
    builtin_server: Option<crate::win_vnc::ServerHandle>,
    stream_server: Option<crate::stream_host::StreamHostHandle>,
    _password_file: Option<vnc::PasswordFile>,
    _temp_dir: Option<tempfile::TempDir>,
}

#[derive(Default)]
pub struct HostManager {
    inner: Mutex<HostRuntime>,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
struct EnvInfo {
    platform: String,
    desktop_env: String,
    backend: String,
    installed: bool,
    binary: Option<String>,
    missing_tool: Option<String>,
    detail: String,
}

pub fn detect_linux_desktop(session_type: &str, current_desktop: &str) -> (&'static str, &'static str) {
    let st = session_type.trim().to_ascii_lowercase();
    let de = current_desktop.trim().to_ascii_lowercase();
    if st == "wayland" {
        if de.contains("gnome") {
            ("Wayland (GNOME)", "gnome-remote-desktop")
        } else if de.contains("kde") || de.contains("plasma") {
            ("Wayland (KDE)", "krfb")
        } else {
            ("Wayland (wlroots)", "wayvnc")
        }
    } else {
        ("X11", "x11vnc")
    }
}

pub fn infer_windows_backend(path: &str) -> &'static str {
    let lower = Path::new(path)
        .file_name()
        .map(|n| n.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    if lower.contains("tvnserver") {
        "TightVNC"
    } else if lower.contains("winvnc") || lower.contains("tigervnc") {
        "TigerVNC"
    } else {
        "VNC Server"
    }
}

pub fn resolve_host_password(
    cfg: &HostConfig,
    saved_fixed: Option<String>,
) -> Result<Zeroizing<String>, String> {
    if cfg.use_fixed_password {
        let pw = saved_fixed
            .filter(|s| !s.is_empty())
            .ok_or_else(|| i18n::t("host_need_fixed_pw").to_string())?;
        vnc::encode_password(&pw)?;
        Ok(Zeroizing::new(pw))
    } else {
        Ok(vnc::random_password())
    }
}

fn detect_env(cfg: &HostConfig) -> EnvInfo {
    if cfg.protocol == "h264" {
        let (platform, desktop_env) = {
            #[cfg(target_os = "windows")]
            {
                ("windows", "Windows")
            }
            #[cfg(target_os = "macos")]
            {
                ("macos", "macOS")
            }
            #[cfg(target_os = "linux")]
            {
                let st = std::env::var("XDG_SESSION_TYPE").unwrap_or_default();
                let de = std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default();
                ("linux", detect_linux_desktop(&st, &de).0)
            }
        };
        return EnvInfo {
            platform: platform.into(),
            desktop_env: desktop_env.into(),
            backend: "Native H.264".into(),
            installed: true,
            binary: None,
            missing_tool: None,
            detail: i18n::t("host_native_h264_ready").into(),
        };
    }

    #[cfg(target_os = "windows")]
    {
        if !cfg.server_path.is_empty() {
            if Path::new(&cfg.server_path).is_file() {
                let backend = infer_windows_backend(&cfg.server_path).to_string();
                return EnvInfo {
                    platform: "windows".into(),
                    desktop_env: "Windows".into(),
                    backend: backend.clone(),
                    installed: true,
                    binary: Some(cfg.server_path.clone()),
                    missing_tool: None,
                    detail: i18n::tf("host_win_detected", &[("backend", &backend)]),
                };
            }
            return EnvInfo {
                platform: "windows".into(),
                desktop_env: "Windows".into(),
                backend: "none".into(),
                installed: false,
                binary: None,
                missing_tool: None,
                detail: i18n::t("server_not_found").into(),
            };
        }
        EnvInfo {
            platform: "windows".into(),
            desktop_env: "Windows".into(),
            backend: "Built-in VNC".into(),
            installed: true,
            binary: None,
            missing_tool: None,
            detail: i18n::t("host_builtin_win_ready").into(),
        }
    }

    #[cfg(target_os = "linux")]
    {
        let st = std::env::var("XDG_SESSION_TYPE").unwrap_or_default();
        let de = std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default();
        let (desktop_env, preferred) = detect_linux_desktop(&st, &de);

        if !cfg.server_path.is_empty() && Path::new(&cfg.server_path).is_file() {
            let name = Path::new(&cfg.server_path)
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| preferred.to_string());
            return EnvInfo {
                platform: "linux".into(),
                desktop_env: desktop_env.into(),
                backend: name,
                installed: true,
                binary: Some(cfg.server_path.clone()),
                missing_tool: None,
                detail: i18n::tf("host_custom_server", &[("desktop", desktop_env)]),
            };
        }

        match preferred {
            "gnome-remote-desktop" => {
                if let Some(bin) = store::find_in_path("grdctl") {
                    EnvInfo {
                        platform: "linux".into(),
                        desktop_env: desktop_env.into(),
                        backend: "gnome-remote-desktop".into(),
                        installed: true,
                        binary: Some(bin),
                        missing_tool: None,
                        detail: i18n::t("host_linux_grdctl_ok").into(),
                    }
                } else {
                    EnvInfo {
                        platform: "linux".into(),
                        desktop_env: desktop_env.into(),
                        backend: "gnome-remote-desktop".into(),
                        installed: false,
                        binary: None,
                        missing_tool: None,
                        detail: i18n::t("host_linux_grdctl_missing").into(),
                    }
                }
            }
            "krfb" => {
                if let Some(bin) = store::find_in_path("krfb") {
                    EnvInfo {
                        platform: "linux".into(),
                        desktop_env: desktop_env.into(),
                        backend: "krfb".into(),
                        installed: true,
                        binary: Some(bin),
                        missing_tool: None,
                        detail: i18n::t("host_linux_krfb_ok").into(),
                    }
                } else {
                    EnvInfo {
                        platform: "linux".into(),
                        desktop_env: desktop_env.into(),
                        backend: "krfb".into(),
                        installed: false,
                        binary: None,
                        missing_tool: Some("krfb".into()),
                        detail: i18n::t("host_linux_krfb_missing").into(),
                    }
                }
            }
            "wayvnc" => {
                if let Some(bin) = store::find_in_path("wayvnc") {
                    EnvInfo {
                        platform: "linux".into(),
                        desktop_env: desktop_env.into(),
                        backend: "wayvnc".into(),
                        installed: true,
                        binary: Some(bin),
                        missing_tool: None,
                        detail: i18n::t("host_linux_wayvnc_ok").into(),
                    }
                } else {
                    EnvInfo {
                        platform: "linux".into(),
                        desktop_env: desktop_env.into(),
                        backend: "wayvnc".into(),
                        installed: false,
                        binary: None,
                        missing_tool: Some("wayvnc".into()),
                        detail: i18n::t("host_linux_wayvnc_missing").into(),
                    }
                }
            }
            _ => {
                if let Some(bin) = store::find_in_path("x11vnc") {
                    EnvInfo {
                        platform: "linux".into(),
                        desktop_env: desktop_env.into(),
                        backend: "x11vnc".into(),
                        installed: true,
                        binary: Some(bin),
                        missing_tool: None,
                        detail: i18n::t("host_linux_x11vnc_ok").into(),
                    }
                } else if let Some(bin) = store::find_in_path("x0vncserver") {
                    EnvInfo {
                        platform: "linux".into(),
                        desktop_env: desktop_env.into(),
                        backend: "x0vncserver".into(),
                        installed: true,
                        binary: Some(bin),
                        missing_tool: None,
                        detail: i18n::t("host_linux_x0vnc_ok").into(),
                    }
                } else {
                    EnvInfo {
                        platform: "linux".into(),
                        desktop_env: desktop_env.into(),
                        backend: "x11vnc".into(),
                        installed: false,
                        binary: None,
                        missing_tool: Some("x11vnc".into()),
                        detail: i18n::t("host_linux_x11vnc_missing").into(),
                    }
                }
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        let _ = cfg;
        EnvInfo {
            platform: "macos".into(),
            desktop_env: "macOS".into(),
            backend: "Screen Sharing".into(),
            installed: true,
            binary: None,
            missing_tool: None,
            detail: i18n::t("host_macos_guide").into(),
        }
    }
}

#[cfg(target_os = "macos")]
async fn probe_local_vnc(port: u16) -> bool {
    let connect = tokio::time::timeout(
        Duration::from_millis(450),
        tokio::net::TcpStream::connect(("127.0.0.1", port)),
    )
    .await;
    let Ok(Ok(mut stream)) = connect else {
        return false;
    };
    vnc::check_banner(&mut stream).await.is_ok()
}

fn fixed_password_is_saved() -> bool {
    store::password("local-host", "vnc")
        .ok()
        .flatten()
        .is_some_and(|s| !s.is_empty())
}

fn cleanup_runtime(rt: &mut HostRuntime) {
    if let Some(srv) = rt.stream_server.take() {
        srv.stop();
    }
    if let Some(srv) = rt.builtin_server.take() {
        srv.stop();
    }
    if let Some(mut child) = rt.child.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
    #[cfg(target_os = "linux")]
    if rt.running && rt.backend == "gnome-remote-desktop" {
        let _ = Command::new("grdctl")
            .args(["vnc", "disable"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    rt.running = false;
    rt.current_password = None;
    rt._password_file = None;
    rt._temp_dir = None;
}

impl HostManager {
    pub async fn status(&self, cfg: &HostConfig) -> HostStatus {
        let env = detect_env(cfg);
        let fixed_saved = fixed_password_is_saved();

        #[cfg(target_os = "macos")]
        if cfg.protocol == "vnc" {
            let port = if cfg.port == 0 { 5900 } else { cfg.port };
            let running = probe_local_vnc(port).await;
            let detail = if running {
                i18n::tf("host_macos_running", &[("port", &port.to_string())])
            } else {
                i18n::t("host_macos_guide").into()
            };
            return HostStatus {
                running,
                platform: env.platform,
                desktop_env: env.desktop_env,
                backend: env.backend,
                installed: true,
                port,
                current_password: None,
                detail,
                missing_tool: None,
                fixed_password_saved: fixed_saved,
            };
        }

        {
            let mut rt = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(child) = rt.child.as_mut() {
                if let Ok(Some(_)) = child.try_wait() {
                    rt.child = None;
                    rt.running = false;
                    rt.current_password = None;
                    rt._password_file = None;
                    rt._temp_dir = None;
                }
            }
            if rt.running {
                let port = rt.port;
                let backend = if rt.backend.is_empty() {
                    env.backend.clone()
                } else {
                    rt.backend.clone()
                };
                HostStatus {
                    running: true,
                    platform: env.platform,
                    desktop_env: env.desktop_env,
                    backend: backend.clone(),
                    installed: true,
                    port,
                    current_password: rt.current_password.as_ref().map(|s| s.to_string()),
                    detail: i18n::tf(
                        "host_running_detail",
                        &[("backend", &backend), ("port", &port.to_string())],
                    ),
                    missing_tool: None,
                    fixed_password_saved: fixed_saved,
                }
            } else {
                HostStatus {
                    running: false,
                    platform: env.platform,
                    desktop_env: env.desktop_env,
                    backend: env.backend,
                    installed: env.installed,
                    port: cfg.port,
                    current_password: None,
                    detail: env.detail,
                    missing_tool: env.missing_tool,
                    fixed_password_saved: fixed_saved,
                }
            }
        }
    }

    pub async fn start(&self, cfg: &HostConfig) -> Result<HostStatus, String> {
        cfg.validate()?;

        if cfg.protocol == "h264" {
            let saved_fixed = if cfg.use_fixed_password {
                store::password("local-host", "vnc")?
            } else {
                None
            };
            let password = resolve_host_password(cfg, saved_fixed)?;
            {
                let mut rt = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                cleanup_runtime(&mut rt);
            }
            let srv = crate::stream_host::start_stream_host(cfg.port, password.clone()).await?;
            {
                let mut rt = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                cleanup_runtime(&mut rt);
                rt.running = true;
                rt.port = cfg.port;
                rt.backend = "Native H.264".into();
                rt.current_password = Some(password);
                rt.stream_server = Some(srv);
            }
            return Ok(self.status(cfg).await);
        }

        #[cfg(target_os = "macos")]
        {
            return Ok(self.status(cfg).await);
        }

        #[cfg(not(target_os = "macos"))]
        {
            let env = detect_env(cfg);
            if !env.installed {
                return Err(env.detail);
            }
            let saved_fixed = if cfg.use_fixed_password {
                store::password("local-host", "vnc")?
            } else {
                None
            };
            let password = resolve_host_password(cfg, saved_fixed)?;

            // Stop any previously running host before binding the port again
            {
                let mut rt = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                cleanup_runtime(&mut rt);
            }

            let (mut spawned_child, builtin_holder, pf_holder, tmp_holder): (
                Option<Child>,
                Option<crate::win_vnc::ServerHandle>,
                Option<vnc::PasswordFile>,
                Option<tempfile::TempDir>,
            ) = {
                #[cfg(target_os = "windows")]
                {
                    if let Some(bin) = env.binary.clone() {
                        use std::os::windows::process::CommandExt;
                        let pf = vnc::PasswordFile::new(&password)?;
                        let mut cmd = Command::new(&bin);
                        cmd.args(["-rfbport", &cfg.port.to_string()])
                            .arg("-PasswordFile")
                            .arg(&pf.path)
                            .args(["-SecurityTypes", "VncAuth", "-AlwaysShared", "1"])
                            .creation_flags(0x08000000)
                            .stdin(Stdio::null())
                            .stdout(Stdio::null())
                            .stderr(Stdio::null());
                        let child = cmd
                            .spawn()
                            .map_err(|e| i18n::tf("host_start_err", &[("e", &e.to_string())]))?;
                        (Some(child), None, Some(pf), None)
                    } else {
                        let srv =
                            crate::win_vnc::start_windows_server(cfg.port, password.clone())
                                .await?;
                        (None, Some(srv), None, None)
                    }
                }

                #[cfg(target_os = "linux")]
                {
                    let Some(bin) = env.binary.clone() else {
                        return Err(env.detail);
                    };
                    let mut spawned_child = None;
                    let mut pf_holder = None;
                    let mut tmp_holder = None;
                    match env.backend.as_str() {
                        "gnome-remote-desktop" => {
                            let _ = Command::new(&bin)
                                .args(["vnc", "set-password", &password])
                                .stdin(Stdio::null())
                                .stdout(Stdio::null())
                                .stderr(Stdio::null())
                                .status();
                            let st = Command::new(&bin)
                                .args(["vnc", "enable"])
                                .stdin(Stdio::null())
                                .stdout(Stdio::null())
                                .stderr(Stdio::null())
                                .status()
                                .map_err(|e| {
                                    i18n::tf(
                                        "host_linux_start_err",
                                        &[("tool", "grdctl"), ("e", &e.to_string())],
                                    )
                                })?;
                            if !st.success() {
                                return Err(i18n::t("host_linux_grdctl_enable_err").into());
                            }
                        }
                        "wayvnc" => {
                            use std::os::unix::fs::PermissionsExt;
                            let dir = tempfile::Builder::new()
                                .prefix("vncdock-wayvnc-")
                                .tempdir()
                                .map_err(|e| e.to_string())?;
                            std::fs::set_permissions(dir.path(), std::fs::Permissions::from_mode(0o700))
                                .map_err(|e| e.to_string())?;
                            let cfg_path = dir.path().join("wayvnc.conf");
                            let content = format!(
                                "enable_auth=true\nusername=vncdock\npassword={}\n",
                                &*password
                            );
                            std::fs::write(&cfg_path, content).map_err(|e| e.to_string())?;
                            std::fs::set_permissions(&cfg_path, std::fs::Permissions::from_mode(0o600))
                                .map_err(|e| e.to_string())?;
                            let child = Command::new(&bin)
                                .arg("-C")
                                .arg(&cfg_path)
                                .args(["0.0.0.0", &cfg.port.to_string()])
                                .stdin(Stdio::null())
                                .stdout(Stdio::null())
                                .stderr(Stdio::null())
                                .spawn()
                                .map_err(|e| {
                                    i18n::tf(
                                        "host_linux_start_err",
                                        &[("tool", "wayvnc"), ("e", &e.to_string())],
                                    )
                                })?;
                            spawned_child = Some(child);
                            tmp_holder = Some(dir);
                        }
                        "krfb" => {
                            let child = Command::new(&bin)
                                .arg("--nodialog")
                                .stdin(Stdio::null())
                                .stdout(Stdio::null())
                                .stderr(Stdio::null())
                                .spawn()
                                .map_err(|e| {
                                    i18n::tf(
                                        "host_linux_start_err",
                                        &[("tool", "krfb"), ("e", &e.to_string())],
                                    )
                                })?;
                            spawned_child = Some(child);
                        }
                        "x0vncserver" => {
                            let pf = vnc::PasswordFile::new(&password)?;
                            let display = std::env::var("DISPLAY").unwrap_or_else(|_| ":0".into());
                            let child = Command::new(&bin)
                                .args(["-display", &display, "-rfbport", &cfg.port.to_string()])
                                .arg("-PasswordFile")
                                .arg(&pf.path)
                                .arg("-AlwaysShared")
                                .stdin(Stdio::null())
                                .stdout(Stdio::null())
                                .stderr(Stdio::null())
                                .spawn()
                                .map_err(|e| {
                                    i18n::tf(
                                        "host_linux_start_err",
                                        &[("tool", "x0vncserver"), ("e", &e.to_string())],
                                    )
                                })?;
                            spawned_child = Some(child);
                            pf_holder = Some(pf);
                        }
                        _ => {
                            let pf = vnc::PasswordFile::new(&password)?;
                            let display = std::env::var("DISPLAY").unwrap_or_else(|_| ":0".into());
                            let mut cmd = Command::new(&bin);
                            cmd.args(["-display", &display]);
                            if let Ok(auth) = std::env::var("XAUTHORITY") {
                                if !auth.is_empty() {
                                    cmd.args(["-auth", &auth]);
                                }
                            }
                            cmd.arg("-rfbauth")
                                .arg(&pf.path)
                                .args([
                                    "-rfbport",
                                    &cfg.port.to_string(),
                                    "-forever",
                                    "-shared",
                                    "-noxdamage",
                                ])
                                .stdin(Stdio::null())
                                .stdout(Stdio::null())
                                .stderr(Stdio::null());
                            let child = cmd
                                .spawn()
                                .map_err(|e| {
                                    i18n::tf(
                                        "host_linux_start_err",
                                        &[("tool", "x11vnc"), ("e", &e.to_string())],
                                    )
                                })?;
                            spawned_child = Some(child);
                            pf_holder = Some(pf);
                        }
                    }
                    (spawned_child, None, pf_holder, tmp_holder)
                }
            };

            // Brief check to catch immediate process crashes (e.g., port in use or invalid flags)
            if let Some(ref mut child) = spawned_child {
                tokio::time::sleep(Duration::from_millis(250)).await;
                if let Ok(Some(status)) = child.try_wait() {
                    return Err(i18n::tf(
                        "host_exited_early",
                        &[
                            ("status", &status.to_string()),
                            ("port", &cfg.port.to_string()),
                        ],
                    ));
                }
            }

            {
                let mut rt = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                cleanup_runtime(&mut rt);
                rt.running = true;
                rt.port = cfg.port;
                rt.backend = env.backend;
                rt.current_password = Some(password);
                rt.child = spawned_child;
                rt.builtin_server = builtin_holder;
                rt._password_file = pf_holder;
                rt._temp_dir = tmp_holder;
            }
            Ok(self.status(cfg).await)
        }
    }

    pub async fn stop(&self, cfg: &HostConfig) -> Result<HostStatus, String> {
        self.stop_sync();
        Ok(self.status(cfg).await)
    }

    pub fn stop_sync(&self) {
        let mut rt = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        cleanup_runtime(&mut rt);
    }

    pub async fn refresh_password(&self, cfg: &HostConfig) -> Result<HostStatus, String> {
        if cfg.use_fixed_password {
            return Err(i18n::t("host_fixed_no_refresh").into());
        }
        let is_running = self.inner.lock().unwrap_or_else(|e| e.into_inner()).running;
        if !is_running {
            return Err(i18n::t("host_not_running").into());
        }
        self.stop_sync();
        self.start(cfg).await
    }

    pub async fn install_local_vnc(
        &self,
        cfg: &HostConfig,
        sudo_password: &str,
        tool: &str,
    ) -> Result<HostStatus, String> {
        let pkg = connection::validate_install_tool(tool)?;
        #[cfg(not(target_os = "linux"))]
        {
            let _ = (cfg, sudo_password, pkg);
            return Err(i18n::t("host_install_linux_only").into());
        }
        #[cfg(target_os = "linux")]
        {
            if sudo_password.is_empty() {
                return Err(i18n::t("host_install_need_sudo").into());
            }
            let cmd_str = connection::build_install_script(pkg)?;
            let pw = Zeroizing::new(format!("{sudo_password}\n{sudo_password}\n"));
            let output = tokio::task::spawn_blocking(move || -> Result<(), String> {
                use std::io::Write;
                let mut child = Command::new("sh")
                    .arg("-c")
                    .arg(&cmd_str)
                    .stdin(Stdio::piped())
                    .stdout(Stdio::piped())
                    .stderr(Stdio::piped())
                    .spawn()
                    .map_err(|e| i18n::tf("host_install_exec_err", &[("e", &e.to_string())]))?;
                if let Some(mut stdin) = child.stdin.take() {
                    let _ = stdin.write_all(pw.as_bytes());
                }
                let out = child
                    .wait_with_output()
                    .map_err(|e| i18n::tf("host_install_wait_err", &[("e", &e.to_string())]))?;
                if !out.status.success() {
                    let msg = String::from_utf8_lossy(&out.stderr);
                    let detail = msg.trim();
                    return Err(if detail.is_empty() {
                        i18n::tf("host_install_failed", &[("pkg", pkg)])
                    } else {
                        i18n::tf(
                            "host_install_failed_detail",
                            &[("pkg", pkg), ("detail", detail)],
                        )
                    });
                }
                Ok(())
            })
            .await
            .map_err(|e| i18n::tf("host_install_task_err", &[("e", &e.to_string())]))?;
            output?;
            Ok(self.status(cfg).await)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_linux_desktop_variants() {
        assert_eq!(detect_linux_desktop("x11", "ubuntu:GNOME"), ("X11", "x11vnc"));
        assert_eq!(detect_linux_desktop("", ""), ("X11", "x11vnc"));
        assert_eq!(
            detect_linux_desktop("wayland", "ubuntu:GNOME"),
            ("Wayland (GNOME)", "gnome-remote-desktop")
        );
        assert_eq!(
            detect_linux_desktop("wayland", "KDE"),
            ("Wayland (KDE)", "krfb")
        );
        assert_eq!(
            detect_linux_desktop("wayland", "Hyprland"),
            ("Wayland (wlroots)", "wayvnc")
        );
        assert_eq!(
            detect_linux_desktop("wayland", "sway"),
            ("Wayland (wlroots)", "wayvnc")
        );
    }

    #[test]
    fn infers_windows_backend_name() {
        assert_eq!(
            infer_windows_backend(r"C:\Program Files\TigerVNC\winvnc4.exe"),
            "TigerVNC"
        );
        assert_eq!(
            infer_windows_backend(r"C:\Program Files\TightVNC\tvnserver.exe"),
            "TightVNC"
        );
        assert_eq!(infer_windows_backend(r"C:\tools\customvnc.exe"), "VNC Server");
    }

    #[test]
    fn resolves_random_and_fixed_host_passwords() {
        let mut cfg = HostConfig::default();
        let rp = resolve_host_password(&cfg, None).unwrap();
        assert_eq!(rp.len(), 8);
        assert!(vnc::encode_password(&rp).is_ok());

        cfg.use_fixed_password = true;
        assert!(resolve_host_password(&cfg, None).is_err());
        assert!(resolve_host_password(&cfg, Some("".into())).is_err());
        assert!(resolve_host_password(&cfg, Some("123456789".into())).is_err());
        let fixed = resolve_host_password(&cfg, Some("desk1234".into())).unwrap();
        assert_eq!(&*fixed, "desk1234");
    }

    #[tokio::test]
    async fn host_manager_default_status_is_stopped() {
        let mgr = HostManager::default();
        let cfg = HostConfig::default();
        let st = mgr.status(&cfg).await;
        assert_eq!(st.port, 5900);
        #[cfg(not(target_os = "macos"))]
        assert!(!st.running);
        assert!(mgr.refresh_password(&cfg).await.is_err());
    }
}
