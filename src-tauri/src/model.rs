use crate::i18n;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

fn default_vnc_auth() -> String {
    "auto".into()
}
fn default_dpi_scale_mode() -> String {
    "native".into()
}
fn default_encoding() -> String {
    "auto".into()
}
fn default_compress_level() -> u8 {
    2
}
fn default_quality_level() -> u8 {
    8
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayOptions {
    #[serde(default = "default_dpi_scale_mode")]
    pub dpi_scale_mode: String,
    #[serde(default)]
    pub remote_resize: bool,
    #[serde(default)]
    pub view_only: bool,
    #[serde(default)]
    pub full_screen: bool,
    #[serde(default = "default_encoding")]
    pub encoding: String,
    #[serde(default = "default_compress_level")]
    pub compress_level: u8,
    #[serde(default = "default_quality_level")]
    pub quality_level: u8,
}
impl Default for DisplayOptions {
    fn default() -> Self {
        Self {
            dpi_scale_mode: default_dpi_scale_mode(),
            remote_resize: false,
            view_only: false,
            full_screen: false,
            encoding: default_encoding(),
            compress_level: default_compress_level(),
            quality_level: default_quality_level(),
        }
    }
}
impl DisplayOptions {
    pub fn validate(&self) -> Result<(), String> {
        if !matches!(self.dpi_scale_mode.as_str(), "native" | "system") {
            return Err(i18n::t("invalid_dpi_scale_mode").into());
        }
        if !matches!(
            self.encoding.as_str(),
            "auto" | "tight" | "zrle" | "hextile" | "raw"
        ) {
            return Err(i18n::t("invalid_encoding").into());
        }
        if self.compress_level > 9 || self.quality_level > 9 {
            return Err(i18n::t("invalid_compression_quality").into());
        }
        Ok(())
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Machine {
    pub id: String,
    pub name: String,
    pub group: String,
    pub os: String,
    pub host: String,
    pub mode: String,
    pub ssh_port: u16,
    pub username: String,
    pub auth: String,
    pub key_path: String,
    pub vnc_host: String,
    pub vnc_port: u16,
    pub auto_start: bool,
    #[serde(default = "default_vnc_auth")]
    pub vnc_auth: String,
    #[serde(default)]
    pub force_tcp: bool,
    #[serde(default)]
    pub display_options: DisplayOptions,
    pub display: String,
    pub xauthority: String,
    pub remote_password_file: String,
    pub viewer_path: String,
    pub note: String,
}
impl Machine {
    pub fn validate(&self) -> Result<(), String> {
        if self.id.is_empty()
            || self.id.len() > 80
            || !self
                .id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-')
        {
            return Err(i18n::t("invalid_machine_id").into());
        }
        if self.name.trim().is_empty() || self.name.len() > 200 {
            return Err(i18n::t("invalid_machine_name").into());
        }
        if self.host.is_empty()
            || self.host.len() > 253
            || self
                .host
                .chars()
                .any(|c| c.is_whitespace() || c == '/' || c == '\0')
        {
            return Err(i18n::t("invalid_host").into());
        }
        if self.ssh_port == 0 || self.vnc_port == 0 {
            return Err(i18n::t("port_zero").into());
        }
        if !matches!(self.mode.as_str(), "ssh" | "direct" | "native" | "ssh-native") {
            return Err(i18n::t("unsupported_mode").into());
        }
        let is_ssh = matches!(self.mode.as_str(), "ssh" | "ssh-native");
        if is_ssh && (self.username.trim().is_empty() || self.vnc_host.is_empty()) {
            return Err(i18n::t("ssh_user_vnc_required").into());
        }
        if self.auth != "password" && self.auth != "key" {
            return Err(i18n::t("unsupported_auth").into());
        }
        if self.vnc_auth != "auto" && self.vnc_auth != "password" {
            return Err(i18n::t("unsupported_vnc_auth").into());
        }
        if self.auth == "key" && is_ssh && self.key_path.is_empty() {
            return Err(i18n::t("key_path_required").into());
        }
        if self.mode == "ssh"
            && self.auto_start
            && (!self.display.starts_with(':')
                || self.display.len() < 2
                || !self.display[1..]
                    .chars()
                    .all(|c| c.is_ascii_digit() || c == '.'))
        {
            return Err(i18n::t("invalid_display").into());
        }
        for s in [
            &self.group,
            &self.username,
            &self.key_path,
            &self.vnc_host,
            &self.xauthority,
            &self.remote_password_file,
            &self.viewer_path,
            &self.note,
        ] {
            if s.len() > 4096 || s.contains('\0') {
                return Err(i18n::t("field_too_long").into());
            }
        }
        self.display_options.validate()?;
        Ok(())
    }
    pub fn host_key(&self) -> String {
        format!("[{}]:{}", self.host, self.ssh_port)
    }
    pub fn uses_ephemeral_vnc(&self) -> bool {
        self.mode == "ssh" && self.auto_start && self.vnc_auth == "auto"
    }
}
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub viewer_path: String,
    #[serde(default)]
    pub language: String,
}
fn default_host_port() -> u16 {
    5900
}
fn default_host_protocol() -> String {
    "h264".into()
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostConfig {
    #[serde(default = "default_host_port")]
    pub port: u16,
    #[serde(default)]
    pub use_fixed_password: bool,
    #[serde(default)]
    pub server_path: String,
    #[serde(default = "default_host_protocol")]
    pub protocol: String,
}
impl Default for HostConfig {
    fn default() -> Self {
        Self {
            port: default_host_port(),
            use_fixed_password: false,
            server_path: String::new(),
            protocol: default_host_protocol(),
        }
    }
}
impl HostConfig {
    pub fn validate(&self) -> Result<(), String> {
        if self.port == 0 {
            return Err(i18n::t("host_port_zero").into());
        }
        if self.server_path.len() > 4096 || self.server_path.contains('\0') {
            return Err(i18n::t("server_path_invalid").into());
        }
        if !matches!(self.protocol.as_str(), "h264" | "vnc") {
            return Err(i18n::t("unsupported_mode").into());
        }
        Ok(())
    }
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostStatus {
    pub running: bool,
    pub platform: String,
    pub desktop_env: String,
    pub backend: String,
    pub installed: bool,
    pub port: u16,
    pub current_password: Option<String>,
    pub detail: String,
    pub missing_tool: Option<String>,
    pub fixed_password_saved: bool,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub version: u32,
    pub machines: Vec<Machine>,
    pub settings: Settings,
    #[serde(default)]
    pub known_hosts: HashMap<String, String>,
    #[serde(default)]
    pub host: HostConfig,
}
impl Default for Config {
    fn default() -> Self {
        Self {
            version: 1,
            settings: Settings::default(),
            known_hosts: HashMap::new(),
            machines: Vec::new(),
            host: HostConfig::default(),
        }
    }
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionStatus {
    pub id: String,
    pub phase: String,
    pub detail: String,
    pub local_port: Option<u16>,
    pub started_at: u64,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub id: String,
    pub time: u64,
    pub message: String,
}
pub fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
pub fn shell_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "'\"'\"'"))
}
pub fn remote_path(s: &str) -> String {
    if let Some(rest) = s.strip_prefix("~/") {
        format!("\"$HOME\"/{}", shell_quote(rest))
    } else {
        shell_quote(s)
    }
}
#[cfg(test)]
pub fn test_machine() -> Machine {
    Machine {
        id: "test-machine".into(),
        name: "Test Machine".into(),
        group: "实验室".into(),
        os: "linux".into(),
        host: "192.168.10.24".into(),
        mode: "ssh".into(),
        ssh_port: 22,
        username: "ubuntu".into(),
        auth: "password".into(),
        key_path: String::new(),
        vnc_host: "127.0.0.1".into(),
        vnc_port: 5900,
        auto_start: true,
        vnc_auth: "auto".into(),
        force_tcp: false,
        display_options: DisplayOptions::default(),
        display: ":0".into(),
        xauthority: "/run/user/1000/gdm/Xauthority".into(),
        remote_password_file: "~/.vnc/x11vnc.pass".into(),
        viewer_path: String::new(),
        note: String::new(),
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn refuses_bad_connection_fields() {
        let mut m = test_machine();
        assert!(m.validate().is_ok());
        m.host = "host; touch /tmp/oops".into();
        assert!(m.validate().is_err());
        m.host = "localhost".into();
        m.display = ":0;reboot".into();
        assert!(m.validate().is_err());
        m.mode = "direct".into();
        assert!(m.validate().is_ok());
    }
    #[test]
    fn shell_paths_are_literal() {
        assert_eq!(shell_quote("it's"), "'it'\"'\"'s'");
        assert_eq!(remote_path("~/a$(x)"), "\"$HOME\"/'a$(x)'");
    }
    #[test]
    fn host_config_defaults_and_validates() {
        let cfg: Config = serde_json::from_str(
            r#"{"version":1,"machines":[],"settings":{"viewerPath":""}}"#,
        )
        .unwrap();
        assert_eq!(cfg.host.port, 5900);
        assert!(!cfg.host.use_fixed_password);
        assert!(cfg.host.server_path.is_empty());
        assert!(cfg.settings.language.is_empty());
        assert!(cfg.host.validate().is_ok());

        let mut bad = cfg.host.clone();
        bad.port = 0;
        assert!(bad.validate().is_err());
        bad.port = 5901;
        bad.server_path = "a\0b".into();
        assert!(bad.validate().is_err());
    }
    #[test]
    fn display_options_defaults_and_validates() {
        let d = DisplayOptions::default();
        assert_eq!(d.dpi_scale_mode, "native");
        assert!(!d.remote_resize);
        assert!(!d.view_only);
        assert!(!d.full_screen);
        assert_eq!(d.encoding, "auto");
        assert_eq!(d.compress_level, 2);
        assert_eq!(d.quality_level, 8);
        assert!(d.validate().is_ok());

        let mut bad = d.clone();
        bad.dpi_scale_mode = "invalid".into();
        assert!(bad.validate().is_err());
        bad.dpi_scale_mode = "system".into();
        bad.encoding = "jpeg".into();
        assert!(bad.validate().is_err());
        bad.encoding = "tight".into();
        bad.compress_level = 10;
        assert!(bad.validate().is_err());
        bad.compress_level = 9;
        bad.quality_level = 10;
        assert!(bad.validate().is_err());
        bad.quality_level = 0;
        assert!(bad.validate().is_ok());
    }
}
