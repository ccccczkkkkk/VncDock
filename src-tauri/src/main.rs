#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod clipboard;
mod connection;
mod host;
mod i18n;
mod model;
mod store;
mod stream_client;
mod stream_host;
mod stream_proto;
mod vnc;
mod win_vnc;
use model::*;
use std::{collections::HashMap, sync::Mutex};
use tauri::{Emitter, Manager, State};
use tokio::sync::watch;

pub struct ManagedSession {
    status: SessionStatus,
    stop: watch::Sender<bool>,
}
#[derive(Default)]
pub struct AppState {
    config_lock: Mutex<()>,
    sessions: Mutex<HashMap<String, ManagedSession>>,
    logs: Mutex<Vec<LogEntry>>,
    probes: Mutex<HashMap<String, String>>,
    host: host::HostManager,
}
pub fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}
fn machine(app: &tauri::AppHandle, id: &str) -> Result<Machine, String> {
    store::read(app)?
        .machines
        .into_iter()
        .find(|m| m.id == id)
        .ok_or_else(|| i18n::t("machine_not_found").into())
}
fn active(phase: &str) -> bool {
    !["idle", "error"].contains(&phase)
}
#[tauri::command]
fn set_language(language: String) {
    i18n::set_lang(&language);
}
#[tauri::command]
fn load_config(app: tauri::AppHandle, state: State<AppState>) -> Result<Config, String> {
    let _g = lock(&state.config_lock);
    let mut c = store::read(&app)?;
    if !c.settings.language.is_empty() {
        i18n::set_lang(&c.settings.language);
    }
    let needs_viewer =
        c.settings.viewer_path.is_empty() || !std::path::Path::new(&c.settings.viewer_path).is_file();
    if needs_viewer {
        if let Some(p) = store::ensure_embedded_viewer(&app).or_else(store::discover_viewer) {
            c.settings.viewer_path = p;
            store::write(&app, &c)?
        }
    }
    Ok(c)
}
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveCredentials {
    ssh_password: Option<String>,
    vnc_password: Option<String>,
}
#[tauri::command]
fn save_machine(
    app: tauri::AppHandle,
    state: State<AppState>,
    machine: Machine,
    credentials: Option<SaveCredentials>,
) -> Result<Config, String> {
    machine.validate()?;
    if let Some(ref creds) = credentials {
        if let Some(ref vnc_pw) = creds.vnc_password {
            if !vnc_pw.is_empty() {
                vnc::encode_password(vnc_pw)?;
            }
        }
    }
    let _g = lock(&state.config_lock);
    if lock(&state.sessions)
        .get(&machine.id)
        .is_some_and(|s| active(&s.status.phase))
    {
        return Err(i18n::t("disconnect_before_edit").into());
    }
    let mut c = store::read(&app)?;
    let mut old_host_key: Option<String> = None;
    if let Some(old) = c.machines.iter_mut().find(|m| m.id == machine.id) {
        if old.host != machine.host
            || old.username != machine.username
            || old.auth != machine.auth
            || old.key_path != machine.key_path
        {
            store::forget(&machine.id)?
        }
        if old.host != machine.host || old.ssh_port != machine.ssh_port {
            old_host_key = Some(old.host_key());
        }
        *old = machine.clone();
    } else {
        if c.machines.len() >= 500 {
            return Err(i18n::t("too_many_machines").into());
        }
        c.machines.push(machine.clone())
    }
    if let Some(old_key) = old_host_key {
        if !c.machines.iter().any(|m| m.host_key() == old_key) {
            c.known_hosts.remove(&old_key);
        }
    }
    store::write(&app, &c)?;
    if let Some(creds) = credentials {
        if let Some(ssh_pw) = creds.ssh_password {
            if !ssh_pw.is_empty() {
                store::save_password(&machine.id, "ssh", &ssh_pw)?;
            }
        }
        if let Some(vnc_pw) = creds.vnc_password {
            if !vnc_pw.is_empty() {
                store::save_password(&machine.id, "vnc", &vnc_pw)?;
            }
        }
    }
    let cleared = {
        let mut sessions = lock(&state.sessions);
        if let Some(s) = sessions.get_mut(&machine.id) {
            if s.status.phase == "error" {
                s.status.phase = "idle".into();
                s.status.detail = String::new();
                Some(s.status.clone())
            } else {
                None
            }
        } else {
            None
        }
    };
    if let Some(status) = cleared {
        let _ = app.emit("session", status);
    }
    Ok(c)
}
#[tauri::command]
fn delete_machine(
    app: tauri::AppHandle,
    state: State<AppState>,
    id: String,
) -> Result<Config, String> {
    let _g = state.config_lock.lock().unwrap();
    if state
        .sessions
        .lock()
        .unwrap()
        .get(&id)
        .is_some_and(|s| active(&s.status.phase))
    {
        return Err(i18n::t("disconnect_before_delete").into());
    }
    let mut c = store::read(&app)?;
    store::forget(&id)?;
    c.machines.retain(|m| m.id != id);
    store::write(&app, &c)?;
    Ok(c)
}
#[tauri::command]
fn save_settings(
    app: tauri::AppHandle,
    state: State<AppState>,
    settings: Settings,
) -> Result<Config, String> {
    if !settings.viewer_path.is_empty() {
        store::validate_viewer(&settings.viewer_path)?
    }
    if !i18n::is_valid_setting_lang(&settings.language) {
        return Err(i18n::t("invalid_language").into());
    }
    if !settings.language.is_empty() {
        i18n::set_lang(&settings.language);
    }
    let _g = state.config_lock.lock().unwrap();
    let mut c = store::read(&app)?;
    c.settings = settings;
    store::write(&app, &c)?;
    Ok(c)
}
#[tauri::command]
fn discover_viewer(app: tauri::AppHandle) -> Option<String> {
    store::ensure_embedded_viewer(&app).or_else(store::discover_viewer)
}
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct CredentialState {
    ssh_saved: bool,
    vnc_saved: bool,
}
#[tauri::command]
fn credential_state(id: String) -> Result<CredentialState, String> {
    Ok(CredentialState {
        ssh_saved: store::password(&id, "ssh")?.is_some(),
        vnc_saved: store::password(&id, "vnc")?.is_some(),
    })
}
#[tauri::command]
fn forget_credentials(id: String) -> Result<(), String> {
    store::forget(&id)
}
#[tauri::command]
fn forget_credential(id: String, kind: String) -> Result<(), String> {
    if kind != "ssh" && kind != "vnc" {
        return Err(i18n::t("invalid_cred_kind").into());
    }
    store::forget_one(&id, &kind)
}
#[tauri::command]
fn forget_host(
    app: tauri::AppHandle,
    state: State<AppState>,
    id: String,
) -> Result<Config, String> {
    let _g = state.config_lock.lock().unwrap();
    let mut c = store::read(&app)?;
    let m = c
        .machines
        .iter()
        .find(|m| m.id == id)
        .ok_or_else(|| i18n::t("machine_not_found").to_string())?;
    let key = m.host_key();
    c.known_hosts.remove(&key);
    store::write(&app, &c)?;
    Ok(c)
}
#[tauri::command]
async fn probe_host(app: tauri::AppHandle, id: String) -> Result<String, String> {
    let m = machine(&app, &id)?;
    let key = connection::probe(&m).await?;
    app.state::<AppState>()
        .probes
        .lock()
        .unwrap()
        .insert(m.host_key(), key.clone());
    Ok(key)
}
#[tauri::command]
fn trust_host(
    app: tauri::AppHandle,
    state: State<AppState>,
    id: String,
    fingerprint: String,
) -> Result<Config, String> {
    let _g = state.config_lock.lock().unwrap();
    let mut c = store::read(&app)?;
    let m = c
        .machines
        .iter()
        .find(|m| m.id == id)
        .ok_or_else(|| i18n::t("machine_not_found").to_string())?;
    let key = m.host_key();
    if state.probes.lock().unwrap().get(&key) != Some(&fingerprint) {
        return Err(i18n::t("probe_expired").into());
    }
    c.known_hosts.insert(key, fingerprint);
    store::write(&app, &c)?;
    Ok(c)
}
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Credentials {
    ssh_password: String,
    vnc_password: String,
    remember: bool,
    use_saved: bool,
}
#[tauri::command]
fn connect_machine(
    app: tauri::AppHandle,
    state: State<AppState>,
    id: String,
    credentials: Credentials,
) -> Result<(), String> {
    let _g = state.config_lock.lock().unwrap();
    let c = store::read(&app)?;
    let m = c
        .machines
        .iter()
        .find(|m| m.id == id)
        .cloned()
        .ok_or_else(|| i18n::t("machine_not_found").to_string())?;
    m.validate()?;
    let mut viewer = if m.viewer_path.is_empty() {
        c.settings.viewer_path.clone()
    } else {
        m.viewer_path.clone()
    };
    if viewer.is_empty() || !std::path::Path::new(&viewer).is_file() {
        if let Some(embedded) = store::ensure_embedded_viewer(&app) {
            viewer = embedded;
        }
    }
    store::validate_viewer(&viewer)?;
    let pin = c.known_hosts.get(&m.host_key()).cloned();
    if m.mode == "ssh" && pin.is_none() {
        return Err(i18n::t("pin_required").into());
    }
    let mut ssh = zeroize::Zeroizing::new(credentials.ssh_password);
    let mut vnc = zeroize::Zeroizing::new(if m.uses_ephemeral_vnc() {
        String::new()
    } else {
        credentials.vnc_password
    });
    if credentials.use_saved {
        if ssh.is_empty() {
            if let Some(s) = store::password(&id, "ssh")? {
                *ssh = s
            }
        }
        if !m.uses_ephemeral_vnc() && vnc.is_empty() {
            if let Some(s) = store::password(&id, "vnc")? {
                *vnc = s
            }
        }
    }
    if m.mode == "ssh" && m.auth == "password" && ssh.is_empty() {
        return Err(i18n::t("ssh_password_required").into());
    }
    let (stop, rx) = watch::channel(false);
    {
        let mut sessions = state.sessions.lock().unwrap();
        if sessions.get(&id).is_some_and(|s| active(&s.status.phase)) {
            return Err(i18n::t("machine_already_active").into());
        }
        sessions.insert(
            id.clone(),
            ManagedSession {
                status: SessionStatus {
                    id: id.clone(),
                    phase: "connecting".into(),
                    detail: i18n::t("phase_connecting").into(),
                    local_port: None,
                    started_at: now(),
                },
                stop,
            },
        );
    }
    tauri::async_runtime::spawn(connection::run(
        app,
        m,
        viewer,
        pin,
        connection::ConnectSecrets {
            ssh,
            vnc,
            remember: credentials.remember,
        },
        rx,
    ));
    Ok(())
}
#[tauri::command]
async fn start_native_stream(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    id: String,
    credentials: Credentials,
) -> Result<stream_client::NativeStreamInfo, String> {
    let (m, pin) = {
        let _g = lock(&state.config_lock);
        let c = store::read(&app)?;
        let m = c
            .machines
            .iter()
            .find(|m| m.id == id)
            .cloned()
            .ok_or_else(|| i18n::t("machine_not_found").to_string())?;
        m.validate()?;
        let pin = c.known_hosts.get(&m.host_key()).cloned();
        (m, pin)
    };
    if m.mode == "ssh-native" && pin.is_none() {
        return Err(i18n::t("pin_required").into());
    }
    let mut ssh = zeroize::Zeroizing::new(credentials.ssh_password);
    let mut vnc = zeroize::Zeroizing::new(credentials.vnc_password);
    if credentials.use_saved {
        if ssh.is_empty() {
            if let Some(s) = store::password(&id, "ssh")? {
                *ssh = s;
            }
        }
        if vnc.is_empty() {
            if let Some(s) = store::password(&id, "vnc")? {
                *vnc = s;
            }
        }
    }
    if m.mode == "ssh-native" && m.auth == "password" && ssh.is_empty() {
        return Err(i18n::t("ssh_password_required").into());
    }
    vnc::encode_password(&vnc)?;

    let (stop, rx) = watch::channel(false);
    {
        let mut sessions = lock(&state.sessions);
        if sessions.get(&id).is_some_and(|s| active(&s.status.phase)) {
            return Err(i18n::t("machine_already_active").into());
        }
        sessions.insert(
            id.clone(),
            ManagedSession {
                status: SessionStatus {
                    id: id.clone(),
                    phase: "connecting".into(),
                    detail: i18n::t("phase_connecting").into(),
                    local_port: None,
                    started_at: now(),
                },
                stop,
            },
        );
    }

    match stream_client::start_native_bridge(
        app.clone(),
        m,
        pin,
        connection::ConnectSecrets {
            ssh,
            vnc,
            remember: credentials.remember,
        },
        rx,
    )
    .await
    {
        Ok(info) => Ok(info),
        Err(e) => {
            connection::report(&app, &id, "error", &e, None);
            Err(e)
        }
    }
}

#[tauri::command]
fn disconnect_machine(state: State<AppState>, id: String) {
    if let Some(s) = state.sessions.lock().unwrap().get(&id) {
        let _ = s.stop.send(true);
    }
}
#[tauri::command]
fn get_sessions(state: State<AppState>) -> Vec<SessionStatus> {
    state
        .sessions
        .lock()
        .unwrap()
        .values()
        .map(|s| s.status.clone())
        .collect()
}
#[tauri::command]
fn get_logs(state: State<AppState>) -> Vec<LogEntry> {
    state.logs.lock().unwrap().clone()
}
#[tauri::command]
fn export_config(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let mut c = store::read(&app)?;
    c.known_hosts.clear();
    std::fs::write(
        path,
        serde_json::to_vec_pretty(&c).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())
}
#[tauri::command]
fn import_config(
    app: tauri::AppHandle,
    state: State<AppState>,
    path: String,
) -> Result<Config, String> {
    let bytes = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    let incoming = store::parse(&bytes)?;
    let _g = lock(&state.config_lock);
    let mut c = store::read(&app)?;
    for mut m in incoming.machines {
        m.id = uuid::Uuid::new_v4().to_string();
        if c.machines.iter().any(|existing| existing.name == m.name) {
            m.name = i18n::tf("import_suffix", &[("name", &m.name)]);
        }
        c.machines.push(m)
    }
    if c.machines.len() > 500 {
        return Err(i18n::t("import_too_many").into());
    }
    store::write(&app, &c)?;
    Ok(c)
}
#[tauri::command]
fn data_location(app: tauri::AppHandle) -> Result<String, String> {
    Ok(store::config_path(&app)?
        .parent()
        .unwrap()
        .to_string_lossy()
        .into())
}

#[tauri::command]
async fn get_host_status(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<HostStatus, String> {
    let cfg = {
        let _g = lock(&state.config_lock);
        store::read(&app)?.host
    };
    Ok(state.host.status(&cfg).await)
}

#[tauri::command]
fn save_host_config(
    app: tauri::AppHandle,
    state: State<AppState>,
    host: HostConfig,
    fixed_password: Option<String>,
) -> Result<Config, String> {
    host.validate()?;
    if !host.server_path.is_empty() {
        store::validate_server_path(&host.server_path)?;
    }
    if let Some(ref pw) = fixed_password {
        if !pw.is_empty() {
            vnc::encode_password(pw)?;
        }
    }
    let _g = lock(&state.config_lock);
    let mut c = store::read(&app)?;
    c.host = host;
    store::write(&app, &c)?;
    if let Some(pw) = fixed_password {
        if !pw.is_empty() {
            store::save_password("local-host", "vnc", &pw)?;
        }
    }
    Ok(c)
}

#[tauri::command]
async fn start_host(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<HostStatus, String> {
    let cfg = {
        let _g = lock(&state.config_lock);
        store::read(&app)?.host
    };
    let st = state.host.start(&cfg).await?;
    let _ = app.emit("host-status", st.clone());
    Ok(st)
}

#[tauri::command]
async fn stop_host(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<HostStatus, String> {
    let cfg = {
        let _g = lock(&state.config_lock);
        store::read(&app)?.host
    };
    let st = state.host.stop(&cfg).await?;
    let _ = app.emit("host-status", st.clone());
    Ok(st)
}

#[tauri::command]
async fn refresh_host_password(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<HostStatus, String> {
    let cfg = {
        let _g = lock(&state.config_lock);
        store::read(&app)?.host
    };
    let st = state.host.refresh_password(&cfg).await?;
    let _ = app.emit("host-status", st.clone());
    Ok(st)
}

#[tauri::command]
async fn install_local_vnc(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    sudo_password: String,
    tool: String,
) -> Result<HostStatus, String> {
    let cfg = {
        let _g = lock(&state.config_lock);
        store::read(&app)?.host
    };
    let pw = zeroize::Zeroizing::new(sudo_password);
    let st = state.host.install_local_vnc(&cfg, &pw, &tool).await?;
    let _ = app.emit("host-status", st.clone());
    Ok(st)
}

#[tauri::command]
async fn install_remote_vnc(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    id: String,
    ssh_password: Option<String>,
    tool: String,
) -> Result<String, String> {
    let (m, pin) = {
        let _g = lock(&state.config_lock);
        let c = store::read(&app)?;
        let m = c
            .machines
            .iter()
            .find(|m| m.id == id)
            .cloned()
            .ok_or_else(|| i18n::t("machine_not_found").to_string())?;
        let pin = c
            .known_hosts
            .get(&m.host_key())
            .cloned()
            .ok_or_else(|| i18n::t("pin_required").to_string())?;
        (m, pin)
    };
    let mut pw = zeroize::Zeroizing::new(ssh_password.unwrap_or_default());
    if pw.is_empty() {
        if let Some(saved) = store::password(&id, "ssh")? {
            *pw = saved;
        }
    }
    if pw.is_empty() {
        return Err(i18n::t("remote_sudo_pw_required").into());
    }
    connection::report(
        &app,
        &id,
        "preparing",
        &i18n::tf("phase_installing_remote", &[("tool", &tool)]),
        None,
    );
    match connection::install_remote_vnc(&m, &pw, &pin, &tool).await {
        Ok(msg) => {
            connection::report(&app, &id, "idle", &msg, None);
            Ok(msg)
        }
        Err(e) => {
            connection::report(&app, &id, "error", &e, None);
            Err(e)
        }
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            store::init_data_dir(app.handle());
            Ok(())
        })
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            set_language,
            load_config,
            save_machine,
            delete_machine,
            save_settings,
            discover_viewer,
            credential_state,
            forget_credentials,
            forget_credential,
            forget_host,
            probe_host,
            trust_host,
            connect_machine,
            start_native_stream,
            disconnect_machine,
            get_sessions,
            get_logs,
            export_config,
            import_config,
            data_location,
            get_host_status,
            save_host_config,
            start_host,
            stop_host,
            refresh_host_password,
            install_local_vnc,
            install_remote_vnc
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                let state = window.state::<AppState>();
                for s in state.sessions.lock().unwrap().values() {
                    let _ = s.stop.send(true);
                }
                state.host.stop_sync();
            }
        })
        .run(tauri::generate_context!())
        .expect("Failed to start VncDock");
}
