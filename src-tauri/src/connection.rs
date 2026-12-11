use crate::{model::*, store, vnc, AppState};
use russh::{
    client,
    keys::{
        ssh_key::{HashAlg, PublicKey},
        PrivateKeyWithHashAlg,
    },
    ChannelMsg, Disconnect,
};
use std::{
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager};
use tokio::{
    net::{TcpListener, TcpStream},
    sync::watch,
    task::JoinSet,
};
use zeroize::Zeroizing;

pub struct HostVerifier {
    pub expected: Option<String>,
    pub observed: Arc<Mutex<Option<String>>>,
}
impl client::Handler for HostVerifier {
    type Error = russh::Error;
    async fn check_server_key(&mut self, key: &PublicKey) -> Result<bool, Self::Error> {
        let fingerprint = key.fingerprint(HashAlg::Sha256).to_string();
        *self.observed.lock().unwrap() = Some(fingerprint.clone());
        Ok(self
            .expected
            .as_ref()
            .map(|e| e == &fingerprint)
            .unwrap_or(true))
    }
}
pub type SshHandle = client::Handle<HostVerifier>;
fn ssh_config(force_tcp: bool) -> Arc<client::Config> {
    Arc::new(client::Config {
        inactivity_timeout: None,
        keepalive_interval: Some(Duration::from_secs(if force_tcp { 15 } else { 20 })),
        keepalive_max: if force_tcp { 8 } else { 3 },
        ..Default::default()
    })
}

pub async fn probe(m: &Machine) -> Result<String, String> {
    let observed = Arc::new(Mutex::new(None));
    let handler = HostVerifier {
        expected: None,
        observed: observed.clone(),
    };
    let timeout_secs = if m.force_tcp { 25 } else { 12 };
    let handle = tokio::time::timeout(
        Duration::from_secs(timeout_secs),
        client::connect(ssh_config(m.force_tcp), (m.host.as_str(), m.ssh_port), handler),
    )
    .await
    .map_err(|_| "连接 SSH 超时，请确认网络和 VPN".to_string())?
    .map_err(|e| format!("SSH 握手失败：{e}"))?;
    let key = observed
        .lock()
        .unwrap()
        .clone()
        .ok_or("服务器没有提供主机密钥")?;
    let _ = handle
        .disconnect(Disconnect::ByApplication, "Host key check", "en")
        .await;
    Ok(key)
}
pub fn report(app: &AppHandle, id: &str, phase: &str, detail: &str, port: Option<u16>) {
    let state = app.state::<AppState>();
    let status = {
        let mut all = state.sessions.lock().unwrap();
        let Some(entry) = all.get_mut(id) else { return };
        entry.status.phase = phase.into();
        entry.status.detail = detail.into();
        entry.status.local_port = port;
        entry.status.clone()
    };
    let log = LogEntry {
        id: id.into(),
        time: now(),
        message: detail.into(),
    };
    {
        let mut logs = state.logs.lock().unwrap();
        logs.push(log.clone());
        let excess = logs.len().saturating_sub(300);
        if excess > 0 {
            logs.drain(..excess);
        }
    }
    let _ = app.emit("session", status);
    let _ = app.emit("connection-log", log);
}
async fn ssh_login(m: &Machine, password: &str, pin: &str) -> Result<SshHandle, String> {
    let observed = Arc::new(Mutex::new(None));
    let handler = HostVerifier {
        expected: Some(pin.into()),
        observed: observed.clone(),
    };
    let connect_timeout = Duration::from_secs(if m.force_tcp { 25 } else { 12 });
    let auth_timeout = Duration::from_secs(if m.force_tcp { 25 } else { 15 });
    let result = tokio::time::timeout(
        connect_timeout,
        client::connect(ssh_config(m.force_tcp), (m.host.as_str(), m.ssh_port), handler),
    )
    .await
    .map_err(|_| "SSH 连接超时，请检查网络 / VPN".to_string())?;
    let mut session=result.map_err(|e|{if let Some(actual)=observed.lock().unwrap().as_ref(){if actual!=pin{return format!("SSH 主机指纹已改变，已阻止认证。当前指纹：{actual}。请核实服务器身份后，在编辑面板重置信任。")}}format!("SSH 连接失败：{e}")})?;
    let auth = if m.auth == "key" {
        let key = russh::keys::load_secret_key(
            &m.key_path,
            if password.is_empty() {
                None
            } else {
                Some(password)
            },
        )
        .map_err(|_| "无法读取私钥，请检查文件格式或私钥口令".to_string())?;
        let hash = session
            .best_supported_rsa_hash()
            .await
            .map_err(|e| e.to_string())?
            .flatten();
        tokio::time::timeout(
            auth_timeout,
            session.authenticate_publickey(
                &m.username,
                PrivateKeyWithHashAlg::new(Arc::new(key), hash),
            ),
        )
        .await
    } else {
        tokio::time::timeout(
            auth_timeout,
            session.authenticate_password(&m.username, password),
        )
        .await
    };
    if !auth
        .map_err(|_| "SSH 认证超时".to_string())?
        .map_err(|e| format!("SSH 认证失败：{e}"))?
        .success()
    {
        return Err(
            "SSH 认证失败，请检查用户名和密码 / 私钥。本版暂不支持交互式多因素认证。".into(),
        );
    }
    Ok(session)
}
pub fn validate_install_tool(tool: &str) -> Result<&'static str, String> {
    match tool.trim() {
        "x11vnc" => Ok("x11vnc"),
        "wayvnc" => Ok("wayvnc"),
        "krfb" => Ok("krfb"),
        _ => Err(format!("不支持自动安装的组件：{tool}")),
    }
}

pub fn build_install_script(tool: &str) -> Result<String, String> {
    let pkg = validate_install_tool(tool)?;
    let script = format!(
        r#"set -eu
if command -v apt-get >/dev/null 2>&1; then
  sudo -S -p '' env DEBIAN_FRONTEND=noninteractive apt-get update && sudo -S -p '' env DEBIAN_FRONTEND=noninteractive apt-get install -y {pkg}
elif command -v dnf >/dev/null 2>&1; then
  sudo -S -p '' dnf install -y {pkg}
elif command -v pacman >/dev/null 2>&1; then
  sudo -S -p '' pacman -Sy --noconfirm {pkg}
else
  echo '未检测到受支持的包管理器（apt-get / dnf / pacman），请手动安装 {pkg}'
  exit 1
fi
"#
    );
    Ok(format!("sh -c {}", shell_quote(&script)))
}

fn extract_remote_error(prefix: &str, output: &[u8]) -> String {
    let text = String::from_utf8_lossy(output);
    let trimmed = text.trim();
    for line in trimmed.lines() {
        let l = line.trim();
        if l.starts_with("MISSING_VNC_TOOL:") {
            return l.to_string();
        }
    }
    if trimmed.is_empty() {
        format!("{prefix}（无输出）")
    } else {
        format!("{prefix}：{trimmed}")
    }
}

async fn exec_remote_with_stdin(
    ssh: &SshHandle,
    command: String,
    stdin_data: Option<&[u8]>,
    timeout: Duration,
    err_prefix: &str,
) -> Result<String, String> {
    let task = async {
        let mut ch = ssh
            .channel_open_session()
            .await
            .map_err(|e| e.to_string())?;
        ch.exec(true, command.as_bytes())
            .await
            .map_err(|e| e.to_string())?;
        if let Some(data) = stdin_data {
            ch.data(data).await.map_err(|e| e.to_string())?;
            let _ = ch.eof().await;
        }
        let mut output = Vec::new();
        let mut exit = None;
        while let Some(msg) = ch.wait().await {
            match msg {
                ChannelMsg::Data { data } | ChannelMsg::ExtendedData { data, .. } => {
                    if output.len() < 16384 {
                        output.extend_from_slice(&data[..data.len().min(16384 - output.len())]);
                    }
                }
                ChannelMsg::ExitStatus { exit_status } => exit = Some(exit_status),
                _ => (),
            }
        }
        if exit != Some(0) {
            return Err(extract_remote_error(err_prefix, &output));
        }
        Ok(String::from_utf8_lossy(&output).trim().to_string())
    };
    tokio::time::timeout(timeout, task)
        .await
        .map_err(|_| format!("{err_prefix}超时"))?
}

async fn exec_remote(ssh: &SshHandle, command: String) -> Result<(), String> {
    exec_remote_with_stdin(
        ssh,
        command,
        None,
        Duration::from_secs(20),
        "启动远端桌面共享失败",
    )
    .await
    .map(|_| ())
}

pub async fn install_remote_vnc(
    m: &Machine,
    ssh_password: &str,
    pin: &str,
    tool: &str,
) -> Result<String, String> {
    let pkg = validate_install_tool(tool)?;
    if ssh_password.is_empty() {
        return Err("请输入远端 SSH / sudo 密码以执行自动安装".into());
    }
    let ssh = ssh_login(m, ssh_password, pin).await?;
    let cmd = build_install_script(pkg)?;
    let stdin = Zeroizing::new(format!("{ssh_password}\n{ssh_password}\n"));
    let res = exec_remote_with_stdin(
        &ssh,
        cmd,
        Some(stdin.as_bytes()),
        Duration::from_secs(180),
        &format!("远端安装 {pkg} 失败"),
    )
    .await;
    let _ = ssh
        .disconnect(Disconnect::ByApplication, "Install finished", "en")
        .await;
    res?;
    Ok(format!("已在远端成功安装 {pkg}"))
}

fn startup_script(m: &Machine, ephemeral: Option<(&str, [u8; 8])>) -> String {
    let (pass_setup, unit_pre, plain_pw_setup) = if let Some((plain, bytes)) = ephemeral {
        let octal: String = bytes.iter().map(|b| format!("\\0{:03o}", b)).collect();
        (
            format!(
                "umask 077\ndesk_pass=\"${{XDG_RUNTIME_DIR:-/tmp}}/vncdock-vnc-$(id -u)-{port}.pass\"\nprintf '%b' '{octal}' > \"$desk_pass\"\nchmod 600 \"$desk_pass\"",
                port = m.vnc_port,
            ),
            "systemctl --user stop \"$unit.service\" >/dev/null 2>&1 || true".to_string(),
            format!("desk_plain_pw={}", shell_quote(plain)),
        )
    } else {
        (
            format!(
                "desk_pass={pass}\nif [ ! -r \"$desk_pass\" ]; then echo '找不到 VNC 密码文件，请先在远端运行 x11vnc -storepasswd，或切换为自动临时密码模式'; exit 1; fi",
                pass = remote_path(&m.remote_password_file),
            ),
            "if systemctl --user is-active --quiet \"$unit.service\"; then echo 'VncDock VNC 服务在运行但端口未就绪，请检查远端服务日志'; exit 1; fi".to_string(),
            "desk_plain_pw=''".to_string(),
        )
    };
    let script = format!(
        r#"set -eu
desk_env=$(systemctl --user show-environment 2>/dev/null || true)
desk_display=$(printf '%s\n' "$desk_env" | sed -n 's/^DISPLAY=//p' | head -n 1)
desk_auth=$(printf '%s\n' "$desk_env" | sed -n 's/^XAUTHORITY=//p' | head -n 1)
desk_type=$(printf '%s\n' "$desk_env" | sed -n 's/^XDG_SESSION_TYPE=//p' | head -n 1 | tr '[:upper:]' '[:lower:]')
desk_de=$(printf '%s\n' "$desk_env" | sed -n 's/^XDG_CURRENT_DESKTOP=//p' | head -n 1 | tr '[:upper:]' '[:lower:]')
unit=vncdock-vnc-{port}
{plain_pw_setup}

if [ "$desk_type" = "wayland" ]; then
  case "$desk_de" in
    *gnome*)
      grdctl_bin=$(command -v grdctl || true)
      if [ -z "$grdctl_bin" ]; then
        echo '远端 GNOME 未安装 gnome-remote-desktop (grdctl)，请在系统设置中启用远程桌面'
        exit 1
      fi
      if [ -n "$desk_plain_pw" ]; then
        "$grdctl_bin" vnc set-password "$desk_plain_pw" >/dev/null 2>&1 || true
      fi
      "$grdctl_bin" vnc enable
      exit 0
      ;;
    *kde*|*plasma*)
      krfb_bin=$(command -v krfb || true)
      if [ -z "$krfb_bin" ]; then
        echo 'MISSING_VNC_TOOL:krfb:远端 KDE Wayland 未安装 krfb，无法自动共享桌面'
        exit 1
      fi
      command -v systemd-run >/dev/null || {{ echo '远端缺少 systemd-run，无法按需启动 krfb'; exit 1; }}
      {unit_pre}
      systemctl --user reset-failed "$unit.service" >/dev/null 2>&1 || true
      systemd-run --user --unit="$unit" --collect --property=PartOf=graphical-session.target "$krfb_bin" --nodialog
      exit 0
      ;;
    *)
      wayvnc_bin=$(command -v wayvnc || true)
      if [ -z "$wayvnc_bin" ]; then
        echo 'MISSING_VNC_TOOL:wayvnc:远端 Wayland 桌面未安装 wayvnc，无法自动共享桌面'
        exit 1
      fi
      command -v systemd-run >/dev/null || {{ echo '远端缺少 systemd-run，无法按需启动 wayvnc'; exit 1; }}
      {unit_pre}
      systemctl --user reset-failed "$unit.service" >/dev/null 2>&1 || true
      umask 077
      wayvnc_cfg="${{XDG_RUNTIME_DIR:-/tmp}}/vncdock-wayvnc-$(id -u)-{port}.conf"
      if [ -n "$desk_plain_pw" ]; then
        printf 'enable_auth=true\nusername=vncdock\npassword=%s\n' "$desk_plain_pw" > "$wayvnc_cfg"
      else
        printf 'enable_auth=false\n' > "$wayvnc_cfg"
      fi
      chmod 600 "$wayvnc_cfg"
      systemd-run --user --unit="$unit" --collect --property=PartOf=graphical-session.target "$wayvnc_bin" -C "$wayvnc_cfg" 127.0.0.1 {port}
      exit 0
      ;;
  esac
fi

x11vnc_bin=$(command -v x11vnc || true)
if [ -z "$x11vnc_bin" ]; then echo 'MISSING_VNC_TOOL:x11vnc:远端未安装 x11vnc，无法共享 X11 桌面'; exit 1; fi
command -v systemd-run >/dev/null || {{ echo '远端缺少 systemd-run，无法按需启动 x11vnc'; exit 1; }}
if [ -z "$desk_display" ]; then desk_display={display}; fi
if [ -z "$desk_auth" ]; then desk_auth={auth}; fi
{pass_setup}
if [ -z "$desk_auth" ] || [ ! -r "$desk_auth" ]; then echo '找不到图形会话认证文件，请确认已登录桌面并检查 Xauthority 路径'; exit 1; fi
{unit_pre}
systemctl --user reset-failed "$unit.service" >/dev/null 2>&1 || true
systemd-run --user --unit="$unit" --collect --property=PartOf=graphical-session.target "$x11vnc_bin" -display "$desk_display" -auth "$desk_auth" -rfbauth "$desk_pass" -localhost -rfbport {port} -forever -shared -noxdamage
"#,
        display = shell_quote(&m.display),
        auth = shell_quote(&m.xauthority),
        pass_setup = pass_setup,
        unit_pre = unit_pre,
        plain_pw_setup = plain_pw_setup,
        port = m.vnc_port
    );
    format!("sh -c {}", shell_quote(&script))
}

async fn stop_managed_vnc(ssh: &SshHandle, port: u16) {
    let cmd = format!(
        "sh -c {}",
        shell_quote(&format!(
            "systemctl --user stop vncdock-vnc-{port}.service >/dev/null 2>&1 || true; rm -f \"${{XDG_RUNTIME_DIR:-/tmp}}/vncdock-vnc-$(id -u)-{port}.pass\" \"${{XDG_RUNTIME_DIR:-/tmp}}/vncdock-wayvnc-$(id -u)-{port}.conf\""
        ))
    );
    let _ = tokio::time::timeout(Duration::from_secs(3), exec_remote(ssh, cmd)).await;
}

enum ProbeError {
    Unreachable(String),
    Auth(String),
}

async fn probe_vnc(ssh: &SshHandle, m: &Machine) -> Result<(), String> {
    let ch = tokio::time::timeout(
        Duration::from_secs(6),
        ssh.channel_open_direct_tcpip(&m.vnc_host, m.vnc_port as u32, "127.0.0.1", 0),
    )
    .await
    .map_err(|_| "VNC 端口连接超时".to_string())?
    .map_err(|_| "无法连接远端 VNC 端口".to_string())?;
    let mut stream = ch.into_stream();
    vnc::check_banner(&mut stream).await
}

async fn probe_vnc_auth(ssh: &SshHandle, m: &Machine, secret: &str) -> Result<(), ProbeError> {
    let ch = tokio::time::timeout(
        Duration::from_secs(6),
        ssh.channel_open_direct_tcpip(&m.vnc_host, m.vnc_port as u32, "127.0.0.1", 0),
    )
    .await
    .map_err(|_| ProbeError::Unreachable("VNC 端口连接超时".to_string()))?
    .map_err(|_| ProbeError::Unreachable("无法连接远端 VNC 端口".to_string()))?;
    let mut stream = ch.into_stream();
    vnc::verify_auth(&mut stream, secret)
        .await
        .map_err(ProbeError::Auth)
}

pub struct ConnectSecrets {
    pub ssh: Zeroizing<String>,
    pub vnc: Zeroizing<String>,
    pub remember: bool,
}
pub async fn run(
    app: AppHandle,
    m: Machine,
    viewer: String,
    pin: Option<String>,
    secrets: ConnectSecrets,
    mut stop: watch::Receiver<bool>,
) {
    // Cancellation drops all in-flight auth/setup futures before any viewer is spawned.
    let setup = prepare(&app, &m, &viewer, pin, secrets);
    let prepared = tokio::select! {result=setup=>Some(result),_ = stop.changed()=>None};
    let Some(result) = prepared else {
        report(&app, &m.id, "idle", "已取消连接", None);
        return;
    };
    let (mut child, ssh, listener, _password_file, managed_vnc_port) = match result {
        Ok(v) => v,
        Err(e) => {
            report(&app, &m.id, "error", &e, None);
            return;
        }
    };
    let mut workers = JoinSet::new();
    let mut tick = tokio::time::interval(Duration::from_secs(1));
    let end = loop {
        tokio::select! {
            _=stop.changed()=>break ("idle","已断开；远端桌面继续运行".to_string()),
            exit=child.wait()=>{
                break match exit{
                    Ok(s) if s.success()=>("idle","Viewer 已关闭，隧道已释放".into()),
                    Ok(s)=>("error",format!("Viewer 已退出（{s}）。请检查 VNC 密码或 Viewer 提示。")),
                    Err(e)=>("error",format!("Viewer 进程异常：{e}"))
                }
            },
            _=tick.tick()=>{if ssh.as_ref().is_some_and(|s|s.is_closed()){break ("error","SSH 连接已中断，请检查网络后重新连接".into())}},
            accepted=async{match &listener{Some(l)=>l.accept().await,None=>std::future::pending().await}}=>{
                match accepted{
                    Ok((mut socket,addr))=>{
                        let _ = socket.set_nodelay(true);
                        let Some(ssh_client) = ssh.as_ref() else { continue; };
                        let ssh=ssh_client.clone();
                        let host=m.vnc_host.clone();
                        let port=m.vnc_port;
                        let mut cancelled=stop.clone();
                        workers.spawn(async move{
                            tokio::select!{
                                _ = cancelled.changed()=>(),
                                _=async move{
                                    if let Ok(ch)=ssh.channel_open_direct_tcpip(host,port as u32,addr.ip().to_string(),addr.port() as u32).await{
                                        let mut stream=ch.into_stream();
                                        let _=tokio::io::copy_bidirectional(&mut socket,&mut stream).await;
                                    }
                                }=>()
                            }
                        });
                    },
                    Err(e)=>break ("error",format!("本地隧道异常：{e}"))
                }
            },
            _=workers.join_next(),if !workers.is_empty()=>{}
        }
    };
    let _ = child.kill().await;
    workers.abort_all();
    while workers.join_next().await.is_some() {}
    if let Some(ssh) = ssh {
        if let Some(port) = managed_vnc_port {
            stop_managed_vnc(&ssh, port).await;
        }
        let _ = ssh
            .disconnect(Disconnect::ByApplication, "Disconnected", "en")
            .await;
    }
    drop(_password_file);
    report(&app, &m.id, end.0, &end.1, None);
}
type Prepared = (
    tokio::process::Child,
    Option<Arc<SshHandle>>,
    Option<TcpListener>,
    Option<vnc::PasswordFile>,
    Option<u16>,
);
async fn prepare(
    app: &AppHandle,
    m: &Machine,
    viewer: &str,
    pin: Option<String>,
    secrets: ConnectSecrets,
) -> Result<Prepared, String> {
    store::validate_viewer(viewer)?;
    let use_ephemeral = m.uses_ephemeral_vnc();
    let mut ephemeral_vnc: Option<Zeroizing<String>> = None;
    let mut managed_vnc_port: Option<u16> = None;
    let (ssh, listener, address, local_port) = if m.mode == "ssh" {
        report(app, &m.id, "authenticating", "正在验证 SSH 身份…", None);
        let ssh = ssh_login(
            m,
            &secrets.ssh,
            pin.as_deref().ok_or("请先确认 SSH 主机指纹")?,
        )
        .await?;
        if secrets.remember && !secrets.ssh.is_empty() {
            store::save_password(&m.id, "ssh", &secrets.ssh)?;
        }
        report(
            app,
            &m.id,
            "preparing",
            "SSH 已登录，正在检查远端桌面…",
            None,
        );
        if use_ephemeral {
            if m.vnc_host != "127.0.0.1" && m.vnc_host != "localhost" {
                return Err("自动启动仅支持 SSH 机器本身的 VNC 服务".into());
            }
            report(
                app,
                &m.id,
                "preparing",
                "正在启动临时桌面共享…",
                None,
            );
            let rp = vnc::random_password();
            let enc = vnc::encode_password(&rp)?;
            exec_remote(&ssh, startup_script(m, Some((&rp, enc)))).await?;
            let mut last_err = None;
            let mut ok = false;
            for _ in 0..8 {
                tokio::time::sleep(Duration::from_millis(600)).await;
                match probe_vnc_auth(&ssh, m, &rp).await {
                    Ok(()) => {
                        ok = true;
                        break;
                    }
                    Err(ProbeError::Unreachable(e)) => last_err = Some(e),
                    Err(ProbeError::Auth(_)) => {
                        return Err(format!(
                            "端口 {} 已被其他 VNC 服务占用，请切换为固定密码模式或更改端口",
                            m.vnc_port
                        ));
                    }
                }
            }
            if !ok {
                return Err(format!(
                    "x11vnc 启动后仍未就绪（{}）；请检查图形会话及 journalctl --user -u vncdock-vnc-{}",
                    last_err.unwrap_or_default(),
                    m.vnc_port
                ));
            }
            ephemeral_vnc = Some(rp);
            managed_vnc_port = Some(m.vnc_port);
        } else {
            match probe_vnc_auth(&ssh, m, &secrets.vnc).await {
                Ok(()) => {}
                Err(ProbeError::Auth(e)) => return Err(e),
                Err(ProbeError::Unreachable(first)) => {
                    if !m.auto_start {
                        return Err(format!("{first}；请启动 VNC 服务，或启用自动启动 x11vnc"));
                    }
                    if m.vnc_host != "127.0.0.1" && m.vnc_host != "localhost" {
                        return Err("自动启动仅支持 SSH 机器本身的 VNC 服务".into());
                    }
                    report(
                        app,
                        &m.id,
                        "preparing",
                        "正在后台启动现有 X11 桌面共享…",
                        None,
                    );
                    exec_remote(&ssh, startup_script(m, None)).await?;
                    let mut ok = false;
                    for _ in 0..8 {
                        tokio::time::sleep(Duration::from_millis(600)).await;
                        match probe_vnc_auth(&ssh, m, &secrets.vnc).await {
                            Ok(()) => {
                                ok = true;
                                break;
                            }
                            Err(ProbeError::Unreachable(_)) => continue,
                            Err(ProbeError::Auth(e)) => return Err(e),
                        }
                    }
                    if !ok {
                        return Err(format!(
                            "x11vnc 启动后仍未就绪；请检查图形会话及 journalctl --user -u vncdock-vnc-{}",
                            m.vnc_port
                        ));
                    }
                }
            }
        }
        let listener = TcpListener::bind(("127.0.0.1", 0))
            .await
            .map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        (
            Some(Arc::new(ssh)),
            Some(listener),
            format!("127.0.0.1::{port}"),
            Some(port),
        )
    } else {
        report(app, &m.id, "preparing", "正在验证 VNC 服务…", None);
        let mut stream = tokio::time::timeout(
            Duration::from_secs(if m.force_tcp { 20 } else { 8 }),
            TcpStream::connect((m.host.as_str(), m.vnc_port)),
        )
        .await
        .map_err(|_| "VNC 连接超时".to_string())?
        .map_err(|e| format!("无法连接 VNC：{e}"))?;
        vnc::verify_auth(&mut stream, &secrets.vnc).await?;
        (
            None,
            None,
            if m.host.contains(':') {
                format!("[{}]::{}", m.host, m.vnc_port)
            } else {
                format!("{}::{}", m.host, m.vnc_port)
            },
            None,
        )
    };
    let vnc_secret = ephemeral_vnc
        .as_deref()
        .map_or(secrets.vnc.as_str(), |v| v.as_str());
    let password_file = if vnc_secret.is_empty() {
        None
    } else {
        Some(vnc::PasswordFile::new(vnc_secret)?)
    };
    if secrets.remember && !use_ephemeral && !secrets.vnc.is_empty() {
        store::save_password(&m.id, "vnc", &secrets.vnc)?;
    }
    let mut command = tokio::process::Command::new(viewer);
    command.arg("-RemoteResize=0");
    if m.force_tcp {
        command.args([
            "-AutoSelect=0",
            "-PreferredEncoding=Tight",
            "-CompressLevel=6",
            "-QualityLevel=5",
        ]);
    }
    if let Some(f) = &password_file {
        command.arg("-PasswordFile").arg(&f.path);
    }
    command
        .arg(&address)
        .kill_on_drop(true)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    let child = command
        .spawn()
        .map_err(|e| format!("无法启动 TigerVNC：{e}"))?;
    report(
        app,
        &m.id,
        "viewer_running",
        if password_file.is_some() {
            "隧道就绪 · TigerVNC 已打开"
        } else {
            "TigerVNC 已打开 · 请在 Viewer 中完成认证"
        },
        local_port,
    );
    Ok((child, ssh, listener, password_file, managed_vnc_port))
}

#[cfg(test)]
mod tests {
    use super::*;
    use russh::{server, server::Server as _, Channel};
    use std::sync::atomic::{AtomicUsize, Ordering};
    #[derive(Clone)]
    struct TestServer {
        auth_count: Arc<AtomicUsize>,
    }
    impl server::Server for TestServer {
        type Handler = Self;
        fn new_client(&mut self, _: Option<std::net::SocketAddr>) -> Self {
            self.clone()
        }
    }
    impl server::Handler for TestServer {
        type Error = russh::Error;
        async fn auth_password(
            &mut self,
            user: &str,
            password: &str,
        ) -> Result<server::Auth, Self::Error> {
            self.auth_count.fetch_add(1, Ordering::SeqCst);
            Ok(if user == "test" && password == "fixture-password" {
                server::Auth::Accept
            } else {
                server::Auth::Reject {
                    proceed_with_methods: None,
                    partial_success: false,
                }
            })
        }
        async fn channel_open_direct_tcpip(
            &mut self,
            ch: Channel<server::Msg>,
            host: &str,
            port: u32,
            _: &str,
            _: u32,
            _: &mut server::Session,
        ) -> Result<bool, Self::Error> {
            if host != "127.0.0.1" || port != 5900 {
                return Ok(false);
            }
            tokio::spawn(async move {
                use tokio::io::{AsyncReadExt, AsyncWriteExt};
                let mut stream = ch.into_stream();
                stream.write_all(b"RFB 003.008\n").await.unwrap();
                let mut buffer = [0; 256];
                while let Ok(n) = stream.read(&mut buffer).await {
                    if n == 0 {
                        break;
                    }
                    if stream.write_all(&buffer[..n]).await.is_err() {
                        break;
                    }
                }
            });
            Ok(true)
        }
    }
    async fn fixture() -> (
        Machine,
        String,
        Arc<AtomicUsize>,
        tokio::task::JoinHandle<()>,
    ) {
        let key = russh::keys::PrivateKey::random(
            &mut rand::rngs::OsRng,
            russh::keys::Algorithm::Ed25519,
        )
        .unwrap();
        let pin = key.public_key().fingerprint(HashAlg::Sha256).to_string();
        let config = Arc::new(server::Config {
            keys: vec![key],
            auth_rejection_time: Duration::from_millis(5),
            auth_rejection_time_initial: Some(Duration::from_millis(5)),
            ..Default::default()
        });
        let listener = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let count = Arc::new(AtomicUsize::new(0));
        let mut server = TestServer {
            auth_count: count.clone(),
        };
        let task = tokio::spawn(async move {
            let _ = server.run_on_socket(config, &listener).await;
        });
        let mut m = test_machine();
        m.host = "127.0.0.1".into();
        m.ssh_port = port;
        m.username = "test".into();
        (m, pin, count, task)
    }
    #[tokio::test]
    async fn real_ssh_auth_and_forwarding() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let (m, pin, _, task) = fixture().await;
        assert_eq!(probe(&m).await.unwrap(), pin);
        let ssh = ssh_login(&m, "fixture-password", &pin).await.unwrap();
        probe_vnc(&ssh, &m).await.unwrap();
        let ch = ssh
            .channel_open_direct_tcpip("127.0.0.1", 5900, "127.0.0.1", 12345)
            .await
            .unwrap();
        let mut stream = ch.into_stream();
        vnc::check_banner(&mut stream).await.unwrap();
        stream.write_all(b"bidirectional test").await.unwrap();
        let mut echoed = [0; 18];
        stream.read_exact(&mut echoed).await.unwrap();
        assert_eq!(&echoed, b"bidirectional test");
        drop(stream);
        ssh.disconnect(Disconnect::ByApplication, "done", "en")
            .await
            .unwrap();
        task.abort();
    }
    #[tokio::test]
    async fn host_mismatch_stops_before_password() {
        let (m, _, count, task) = fixture().await;
        let r = ssh_login(&m, "fixture-password", "SHA256:wrong").await;
        assert!(r.is_err());
        assert_eq!(count.load(Ordering::SeqCst), 0);
        task.abort();
    }
    #[tokio::test]
    async fn wrong_password_is_rejected() {
        let (m, pin, _, task) = fixture().await;
        assert!(ssh_login(&m, "incorrect", &pin).await.is_err());
        task.abort();
    }
    #[test]
    fn install_tool_allowlist_and_script() {
        assert_eq!(validate_install_tool("x11vnc").unwrap(), "x11vnc");
        assert_eq!(validate_install_tool("wayvnc").unwrap(), "wayvnc");
        assert_eq!(validate_install_tool("krfb").unwrap(), "krfb");
        assert!(validate_install_tool("x11vnc; rm -rf /").is_err());
        assert!(validate_install_tool("curl").is_err());
        let script = build_install_script("wayvnc").unwrap();
        assert!(script.contains("apt-get"));
        assert!(script.contains("dnf"));
        assert!(script.contains("pacman"));
        assert!(script.contains("sudo -S"));
        assert!(script.contains("wayvnc"));
    }
    #[test]
    fn startup_script_covers_x11_and_wayland_backends() {
        let m = test_machine();
        let enc = vnc::encode_password("Abcd1234").unwrap();
        let s = startup_script(&m, Some(("Abcd1234", enc)));
        assert!(s.contains("XDG_SESSION_TYPE"));
        assert!(s.contains("XDG_CURRENT_DESKTOP"));
        assert!(s.contains("grdctl"));
        assert!(s.contains("wayvnc"));
        assert!(s.contains("krfb"));
        assert!(s.contains("x11vnc"));
        assert!(s.contains("MISSING_VNC_TOOL:x11vnc:"));
        assert!(s.contains("MISSING_VNC_TOOL:wayvnc:"));
        assert!(s.contains("MISSING_VNC_TOOL:krfb:"));
    }
    #[test]
    fn extract_remote_error_preserves_missing_tool_prefix() {
        let out = b"some warning\nMISSING_VNC_TOOL:wayvnc:missing wayvnc\n";
        assert_eq!(
            extract_remote_error("failed", out),
            "MISSING_VNC_TOOL:wayvnc:missing wayvnc"
        );
        let other = b"permission denied";
        assert_eq!(
            extract_remote_error("failed", other),
            "failed：permission denied"
        );
    }
    #[tokio::test]
    #[ignore]
    async fn live_host_handshake() {
        let m = test_machine();
        let pin = probe(&m).await.unwrap();
        println!("Live SSH handshake OK: {pin}");
    }
}
