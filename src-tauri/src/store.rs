use crate::model::*;
use std::{
    fs,
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager};

pub fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = if let Ok(p) = std::env::var("DESKLINK_DATA_DIR") {
        PathBuf::from(p)
    } else {
        app.path().app_config_dir().map_err(|e| e.to_string())?
    };
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建配置目录：{e}"))?;
    Ok(dir.join("connections.json"))
}
pub fn read(app: &AppHandle) -> Result<Config, String> {
    let p = config_path(app)?;
    if !p.exists() {
        let c = Config::default();
        write(app, &c)?;
        return Ok(c);
    }
    let text = fs::read_to_string(&p).map_err(|e| format!("无法读取配置：{e}"))?;
    parse(&text)
}
pub fn parse(text: &str) -> Result<Config, String> {
    if text.len() > 2_000_000 {
        return Err("配置文件过大".into());
    }
    let c: Config = serde_json::from_str(text).map_err(|e| format!("配置文件格式错误：{e}"))?;
    if c.version != 1 {
        return Err("不支持的配置版本".into());
    }
    if c.machines.len() > 500 {
        return Err("最多支持 500 台机器".into());
    }
    let mut ids = std::collections::HashSet::new();
    for m in &c.machines {
        m.validate()?;
        if !ids.insert(&m.id) {
            return Err("机器 ID 重复".into());
        }
    }
    Ok(c)
}
pub fn write(app: &AppHandle, c: &Config) -> Result<(), String> {
    let p = config_path(app)?;
    let bytes = serde_json::to_vec_pretty(c).map_err(|e| e.to_string())?;
    let mut f = tempfile::NamedTempFile::new_in(p.parent().unwrap()).map_err(|e| e.to_string())?;
    use std::io::Write;
    f.write_all(&bytes).map_err(|e| e.to_string())?;
    f.as_file().sync_all().map_err(|e| e.to_string())?;
    f.persist(&p).map_err(|e| format!("保存配置失败：{e}"))?;
    Ok(())
}
pub fn credential(id: &str, kind: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new("local.desklink.app", &format!("{id}:{kind}"))
        .map_err(|e| format!("凭据库不可用：{e}"))
}
pub fn password(id: &str, kind: &str) -> Result<Option<String>, String> {
    match credential(id, kind)?.get_password() {
        Ok(s) => Ok(Some(s)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("无法读取系统凭据：{e}")),
    }
}
pub fn save_password(id: &str, kind: &str, s: &str) -> Result<(), String> {
    credential(id, kind)?
        .set_password(s)
        .map_err(|e| format!("无法保存到系统凭据库：{e}"))
}
pub fn forget_one(id: &str, kind: &str) -> Result<(), String> {
    match credential(id, kind)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}
pub fn forget(id: &str) -> Result<(), String> {
    for k in ["ssh", "vnc"] {
        forget_one(id, k)?;
    }
    Ok(())
}

pub fn discover_viewer() -> Option<String> {
    let mut paths: Vec<PathBuf> = Vec::new();
    #[cfg(target_os = "windows")]
    {
        for base in [
            std::env::var_os("ProgramFiles"),
            std::env::var_os("ProgramFiles(x86)"),
        ]
        .into_iter()
        .flatten()
        {
            paths.push(PathBuf::from(base).join("TigerVNC/vncviewer.exe"));
        }
        if let Some(profile) = std::env::var_os("USERPROFILE") {
            for sub in ["Downloads", "Desktop"] {
                if let Ok(dir) = fs::read_dir(PathBuf::from(&profile).join(sub)) {
                    for e in dir.flatten() {
                        let n = e.file_name().to_string_lossy().to_lowercase();
                        if n.starts_with("vncviewer") && n.ends_with(".exe") {
                            paths.push(e.path());
                        }
                    }
                }
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        paths.push(PathBuf::from(
            "/Applications/TigerVNC Viewer 1.16.2.app/Contents/MacOS/TigerVNC Viewer",
        ));
        paths.push(PathBuf::from(
            "/Applications/TigerVNC Viewer.app/Contents/MacOS/TigerVNC Viewer",
        ));
    }
    for dir in std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()) {
        for name in ["vncviewer.exe", "vncviewer", "xtigervncviewer"] {
            paths.push(dir.join(name));
        }
    }
    paths
        .into_iter()
        .find(|p| p.is_file())
        .map(|p| p.to_string_lossy().into_owned())
}
pub fn validate_viewer(path: &str) -> Result<(), String> {
    if !Path::new(path).is_file() {
        return Err("找不到 TigerVNC Viewer，请在设置中选择程序文件".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn import_rejects_duplicate_ids() {
        let mut c = Config::default();
        c.machines.push(test_machine());
        c.machines.push(test_machine());
        assert!(parse(&serde_json::to_string(&c).unwrap()).is_err());
    }
    #[test]
    fn config_contains_no_passwords() {
        let s = serde_json::to_string(&Config::default()).unwrap();
        assert!(!s.contains("sshPassword"));
        assert!(!s.contains("vncPassword"));
    }
}

#[cfg(test)]
mod integration_tests {
    use super::*;
    #[test]
    #[ignore]
    fn os_keyring_roundtrip() {
        let id = format!("test-{}", uuid::Uuid::new_v4());
        save_password(&id, "ssh", "temporary-fixture-secret").unwrap();
        let result = password(&id, "ssh");
        let cleanup = forget(&id);
        assert_eq!(result.unwrap().as_deref(), Some("temporary-fixture-secret"));
        cleanup.unwrap();
        assert!(password(&id, "ssh").unwrap().is_none());
    }
}
