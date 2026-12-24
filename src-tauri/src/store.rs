use crate::{i18n, model::*};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::OnceLock,
};
#[cfg(any(target_os = "macos", test))]
use std::{collections::HashMap, sync::Mutex};
use tauri::{AppHandle, Manager};

static DATA_DIR: OnceLock<PathBuf> = OnceLock::new();
#[cfg(any(target_os = "macos", test))]
static VAULT_LOCK: Mutex<()> = Mutex::new(());

pub fn init_data_dir(app: &AppHandle) {
    if let Ok(cfg_path) = config_path(app) {
        if let Some(dir) = cfg_path.parent() {
            let _ = DATA_DIR.set(dir.to_path_buf());
        }
    }
}

include!(concat!(env!("OUT_DIR"), "/embedded_viewer.rs"));

fn fnv1a64(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn extract_embedded_to(base_dir: &Path, name: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    let bin_dir = base_dir.join("bin");
    fs::create_dir_all(&bin_dir)
        .map_err(|e| i18n::tf("embedded_dir_err", &[("e", &e.to_string())]))?;
    let target = bin_dir.join(name);
    let stamp = bin_dir.join(format!("{name}.stamp"));
    let expected = format!("{}:{:016x}", bytes.len(), fnv1a64(bytes));

    if target.is_file() {
        if let Ok(existing) = fs::read_to_string(&stamp) {
            if existing.trim() == expected {
                return Ok(target);
            }
        }
    }

    let mut tmp = tempfile::NamedTempFile::new_in(&bin_dir)
        .map_err(|e| i18n::tf("embedded_write_err", &[("e", &e.to_string())]))?;
    use std::io::Write;
    tmp.write_all(bytes)
        .map_err(|e| i18n::tf("embedded_write_err", &[("e", &e.to_string())]))?;
    tmp.as_file()
        .sync_all()
        .map_err(|e| i18n::tf("embedded_flush_err", &[("e", &e.to_string())]))?;
    tmp.persist(&target)
        .map_err(|e| i18n::tf("embedded_save_err", &[("e", &e.to_string())]))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&target, fs::Permissions::from_mode(0o755));
    }
    let _ = fs::write(&stamp, expected);
    Ok(target)
}

pub fn ensure_embedded_viewer(app: &AppHandle) -> Option<String> {
    let bytes = EMBEDDED_VIEWER?;
    let base_dir = config_path(app).ok()?.parent()?.to_path_buf();
    extract_embedded_to(&base_dir, EMBEDDED_VIEWER_NAME, bytes)
        .ok()
        .map(|p| p.to_string_lossy().into_owned())
}

pub fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = if let Some(p) = std::env::var("VNCDOCK_DATA_DIR")
        .ok()
        .filter(|s| !s.is_empty())
    {
        PathBuf::from(p)
    } else if let Some(p) = std::env::var("DESKLINK_DATA_DIR")
        .ok()
        .filter(|s| !s.is_empty())
    {
        PathBuf::from(p)
    } else {
        app.path().app_config_dir().map_err(|e| e.to_string())?
    };
    fs::create_dir_all(&dir)
        .map_err(|e| i18n::tf("config_dir_err", &[("e", &e.to_string())]))?;
    Ok(dir.join("connections.json"))
}
pub fn read(app: &AppHandle) -> Result<Config, String> {
    let p = config_path(app)?;
    if !p.exists() {
        let c = Config::default();
        write(app, &c)?;
        return Ok(c);
    }
    let text = fs::read_to_string(&p)
        .map_err(|e| i18n::tf("config_read_err", &[("e", &e.to_string())]))?;
    parse(&text)
}
pub fn parse(text: &str) -> Result<Config, String> {
    if text.len() > 2_000_000 {
        return Err(i18n::t("config_too_large").into());
    }
    let c: Config = serde_json::from_str(text)
        .map_err(|e| i18n::tf("config_parse_err", &[("e", &e.to_string())]))?;
    if c.version != 1 {
        return Err(i18n::t("config_version_err").into());
    }
    if c.machines.len() > 500 {
        return Err(i18n::t("too_many_machines").into());
    }
    let mut ids = std::collections::HashSet::new();
    for m in &c.machines {
        m.validate()?;
        if !ids.insert(&m.id) {
            return Err(i18n::t("duplicate_machine_id").into());
        }
    }
    c.host.validate()?;
    Ok(c)
}
pub fn write(app: &AppHandle, c: &Config) -> Result<(), String> {
    let p = config_path(app)?;
    let bytes = serde_json::to_vec_pretty(c).map_err(|e| e.to_string())?;
    let mut f = tempfile::NamedTempFile::new_in(p.parent().unwrap()).map_err(|e| e.to_string())?;
    use std::io::Write;
    f.write_all(&bytes).map_err(|e| e.to_string())?;
    f.as_file().sync_all().map_err(|e| e.to_string())?;
    f.persist(&p)
        .map_err(|e| i18n::tf("config_save_err", &[("e", &e.to_string())]))?;
    Ok(())
}
#[cfg(any(target_os = "macos", test))]
fn vault_read_map(path: &Path) -> Result<HashMap<String, String>, String> {
    if !path.exists() {
        return Ok(HashMap::new());
    }
    let text = fs::read_to_string(path)
        .map_err(|e| i18n::tf("keyring_read_err", &[("e", &e.to_string())]))?;
    if text.trim().is_empty() {
        return Ok(HashMap::new());
    }
    serde_json::from_str(&text)
        .map_err(|e| i18n::tf("keyring_read_err", &[("e", &e.to_string())]))
}

#[cfg(any(target_os = "macos", test))]
fn vault_write_map(path: &Path, map: &HashMap<String, String>) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| i18n::tf("keyring_save_err", &[("e", "invalid vault path")]))?;
    fs::create_dir_all(parent)
        .map_err(|e| i18n::tf("keyring_save_err", &[("e", &e.to_string())]))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(parent, fs::Permissions::from_mode(0o700));
    }
    let bytes = serde_json::to_vec_pretty(map)
        .map_err(|e| i18n::tf("keyring_save_err", &[("e", &e.to_string())]))?;
    let mut tmp = tempfile::NamedTempFile::new_in(parent)
        .map_err(|e| i18n::tf("keyring_save_err", &[("e", &e.to_string())]))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(tmp.path(), fs::Permissions::from_mode(0o600))
            .map_err(|e| i18n::tf("keyring_save_err", &[("e", &e.to_string())]))?;
    }
    use std::io::Write;
    tmp.write_all(&bytes)
        .map_err(|e| i18n::tf("keyring_save_err", &[("e", &e.to_string())]))?;
    tmp.as_file()
        .sync_all()
        .map_err(|e| i18n::tf("keyring_save_err", &[("e", &e.to_string())]))?;
    tmp.persist(path)
        .map_err(|e| i18n::tf("keyring_save_err", &[("e", &e.to_string())]))?;
    Ok(())
}

#[cfg(any(target_os = "macos", test))]
fn vault_get(path: &Path, id: &str, kind: &str) -> Result<Option<String>, String> {
    let _g = VAULT_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let map = vault_read_map(path)?;
    Ok(map.get(&format!("{id}:{kind}")).cloned())
}

#[cfg(any(target_os = "macos", test))]
fn vault_set(path: &Path, id: &str, kind: &str, s: &str) -> Result<(), String> {
    let _g = VAULT_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut map = vault_read_map(path)?;
    map.insert(format!("{id}:{kind}"), s.to_string());
    vault_write_map(path, &map)
}

#[cfg(any(target_os = "macos", test))]
fn vault_delete(path: &Path, id: &str, kind: &str) -> Result<(), String> {
    let _g = VAULT_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut map = vault_read_map(path)?;
    if map.remove(&format!("{id}:{kind}")).is_some() {
        vault_write_map(path, &map)?;
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn macos_vault_path() -> Result<PathBuf, String> {
    let dir = if let Some(d) = DATA_DIR.get() {
        d.clone()
    } else if let Some(p) = std::env::var("VNCDOCK_DATA_DIR")
        .ok()
        .filter(|s| !s.is_empty())
    {
        PathBuf::from(p)
    } else if let Some(p) = std::env::var("DESKLINK_DATA_DIR")
        .ok()
        .filter(|s| !s.is_empty())
    {
        PathBuf::from(p)
    } else if let Some(home) = std::env::var_os("HOME") {
        PathBuf::from(home)
            .join("Library")
            .join("Application Support")
            .join("local.vncdock.app")
    } else {
        return Err(i18n::tf("keyring_unavailable", &[("e", "HOME not set")]));
    };
    Ok(dir.join("credentials.json"))
}

#[cfg(not(target_os = "macos"))]
pub fn credential(id: &str, kind: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new("local.vncdock.app", &format!("{id}:{kind}"))
        .map_err(|e| i18n::tf("keyring_unavailable", &[("e", &e.to_string())]))
}

pub fn password(id: &str, kind: &str) -> Result<Option<String>, String> {
    #[cfg(target_os = "macos")]
    {
        vault_get(&macos_vault_path()?, id, kind)
    }
    #[cfg(not(target_os = "macos"))]
    {
        match credential(id, kind)?.get_password() {
            Ok(s) => Ok(Some(s)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(i18n::tf("keyring_read_err", &[("e", &e.to_string())])),
        }
    }
}

pub fn save_password(id: &str, kind: &str, s: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        vault_set(&macos_vault_path()?, id, kind, s)
    }
    #[cfg(not(target_os = "macos"))]
    {
        credential(id, kind)?
            .set_password(s)
            .map_err(|e| i18n::tf("keyring_save_err", &[("e", &e.to_string())]))
    }
}

pub fn forget_one(id: &str, kind: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        vault_delete(&macos_vault_path()?, id, kind)
    }
    #[cfg(not(target_os = "macos"))]
    {
        match credential(id, kind)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}
pub fn forget(id: &str) -> Result<(), String> {
    for k in ["ssh", "vnc"] {
        forget_one(id, k)?;
    }
    Ok(())
}

fn current_exe_dir() -> Option<PathBuf> {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
}

#[cfg(any(target_os = "macos", test))]
fn scan_macos_tigervnc_apps(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut apps: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            let name = p
                .file_name()
                .map(|n| n.to_string_lossy().to_ascii_lowercase())
                .unwrap_or_default();
            name.starts_with("tigervnc viewer") && name.ends_with(".app")
        })
        .collect();
    apps.sort();
    apps.reverse();
    for app in apps {
        out.push(app.join("Contents").join("MacOS").join("TigerVNC Viewer"));
    }
}

#[cfg(any(target_os = "macos", test))]
fn collect_macos_vendor_candidates(vendor_dir: &Path, out: &mut Vec<PathBuf>) {
    scan_macos_tigervnc_apps(vendor_dir, out);
    out.push(vendor_dir.join("vncviewer"));
    out.push(vendor_dir.join("TigerVNC Viewer"));
}

fn discover_viewer_from(exe_dir: Option<&Path>) -> Option<String> {
    let mut paths: Vec<PathBuf> = Vec::new();
    if let Some(dir) = exe_dir {
        #[cfg(target_os = "windows")]
        {
            paths.push(dir.join("vendor").join("tigervnc").join("vncviewer.exe"));
            paths.push(dir.join("vncviewer.exe"));
        }
        #[cfg(target_os = "macos")]
        {
            collect_macos_vendor_candidates(&dir.join("vendor").join("tigervnc"), &mut paths);
            if let Some(parent) = dir.parent() {
                collect_macos_vendor_candidates(
                    &parent.join("Resources").join("vendor").join("tigervnc"),
                    &mut paths,
                );
            }
            paths.push(dir.join("vncviewer"));
        }
        #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
        {
            paths.push(dir.join("vendor").join("tigervnc").join("vncviewer"));
            paths.push(dir.join("vendor").join("tigervnc").join("TigerVNC Viewer"));
            paths.push(dir.join("vncviewer"));
        }
    }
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
        scan_macos_tigervnc_apps(Path::new("/Applications"), &mut paths);
        if let Some(home) = std::env::var_os("HOME") {
            scan_macos_tigervnc_apps(&PathBuf::from(home).join("Applications"), &mut paths);
        }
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

pub fn discover_viewer() -> Option<String> {
    let exe_dir = current_exe_dir();
    discover_viewer_from(exe_dir.as_deref())
}

#[allow(dead_code)]
fn discover_vnc_server_from(exe_dir: Option<&Path>) -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        let _ = exe_dir;
        None
    }
    #[cfg(not(target_os = "macos"))]
    {
        let mut paths: Vec<PathBuf> = Vec::new();
        #[cfg(target_os = "windows")]
        {
            if let Some(dir) = exe_dir {
                paths.push(dir.join("vendor").join("tigervnc").join("winvnc4.exe"));
                paths.push(dir.join("vendor").join("tigervnc").join("tvnserver.exe"));
                paths.push(dir.join("winvnc4.exe"));
                paths.push(dir.join("tvnserver.exe"));
            }
            for base in [
                std::env::var_os("ProgramFiles"),
                std::env::var_os("ProgramFiles(x86)"),
            ]
            .into_iter()
            .flatten()
            {
                let b = PathBuf::from(base);
                paths.push(b.join("TigerVNC").join("winvnc4.exe"));
                paths.push(b.join("TightVNC").join("tvnserver.exe"));
            }
            for dir in std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()) {
                for name in ["winvnc4.exe", "tvnserver.exe"] {
                    paths.push(dir.join(name));
                }
            }
        }
        #[cfg(target_os = "linux")]
        {
            if let Some(dir) = exe_dir {
                paths.push(dir.join("vendor").join("tigervnc").join("x0vncserver"));
            }
            for dir in std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()) {
                for name in ["x11vnc", "x0vncserver", "wayvnc", "grdctl", "krfb"] {
                    paths.push(dir.join(name));
                }
            }
        }
        paths
            .into_iter()
            .find(|p| p.is_file())
            .map(|p| p.to_string_lossy().into_owned())
    }
}

#[allow(dead_code)]
pub fn discover_vnc_server() -> Option<String> {
    let exe_dir = current_exe_dir();
    discover_vnc_server_from(exe_dir.as_deref())
}

#[cfg(target_os = "linux")]
pub fn find_in_path(name: &str) -> Option<String> {
    for dir in std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()) {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return Some(candidate.to_string_lossy().into_owned());
        }
    }
    None
}

pub fn validate_viewer(path: &str) -> Result<(), String> {
    if !Path::new(path).is_file() {
        return Err(i18n::t("viewer_not_found").into());
    }
    Ok(())
}

pub fn validate_server_path(path: &str) -> Result<(), String> {
    if !Path::new(path).is_file() {
        return Err(i18n::t("server_not_found").into());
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
    #[test]
    fn bundled_viewer_takes_priority() {
        let dir = tempfile::tempdir().unwrap();
        let vendor = dir.path().join("vendor").join("tigervnc");
        fs::create_dir_all(&vendor).unwrap();
        #[cfg(target_os = "windows")]
        let bundled = vendor.join("vncviewer.exe");
        #[cfg(not(target_os = "windows"))]
        let bundled = vendor.join("vncviewer");
        fs::write(&bundled, b"stub").unwrap();
        let found = discover_viewer_from(Some(dir.path())).unwrap();
        assert_eq!(PathBuf::from(found), bundled);
    }
    #[cfg(target_os = "windows")]
    #[test]
    fn bundled_vnc_server_takes_priority_on_windows() {
        let dir = tempfile::tempdir().unwrap();
        let vendor = dir.path().join("vendor").join("tigervnc");
        fs::create_dir_all(&vendor).unwrap();
        let bundled = vendor.join("winvnc4.exe");
        fs::write(&bundled, b"stub").unwrap();
        let found = discover_vnc_server_from(Some(dir.path())).unwrap();
        assert_eq!(PathBuf::from(found), bundled);
    }
    #[test]
    fn extracts_and_reuses_embedded_viewer_by_stamp() {
        let dir = tempfile::tempdir().unwrap();
        let payload = b"mock-vncviewer-binary-v1";
        let path = extract_embedded_to(dir.path(), "vncviewer.exe", payload).unwrap();
        assert!(path.is_file());
        assert_eq!(fs::read(&path).unwrap(), payload);
        let path2 = extract_embedded_to(dir.path(), "vncviewer.exe", payload).unwrap();
        assert_eq!(path, path2);
        let payload_v2 = b"mock-vncviewer-binary-v2-updated";
        let path3 = extract_embedded_to(dir.path(), "vncviewer.exe", payload_v2).unwrap();
        assert_eq!(fs::read(&path3).unwrap(), payload_v2);
    }
    #[test]
    fn macos_glob_discovers_versioned_tigervnc_app_bundles() {
        let dir = tempfile::tempdir().unwrap();
        let old_bin = dir
            .path()
            .join("TigerVNC Viewer 1.15.0.app")
            .join("Contents")
            .join("MacOS")
            .join("TigerVNC Viewer");
        let new_bin = dir
            .path()
            .join("TigerVNC Viewer 1.17.1.app")
            .join("Contents")
            .join("MacOS")
            .join("TigerVNC Viewer");
        fs::create_dir_all(old_bin.parent().unwrap()).unwrap();
        fs::create_dir_all(new_bin.parent().unwrap()).unwrap();
        fs::write(&old_bin, b"old").unwrap();
        fs::write(&new_bin, b"new").unwrap();

        let mut candidates = Vec::new();
        collect_macos_vendor_candidates(dir.path(), &mut candidates);
        let found = candidates.into_iter().find(|p| p.is_file()).unwrap();
        assert_eq!(found, new_bin);
    }
    #[test]
    fn file_credential_vault_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("credentials.json");
        assert!(vault_get(&path, "m1", "ssh").unwrap().is_none());
        vault_set(&path, "m1", "ssh", "secret-ssh").unwrap();
        vault_set(&path, "m1", "vnc", "vnc12345").unwrap();
        assert_eq!(
            vault_get(&path, "m1", "ssh").unwrap().as_deref(),
            Some("secret-ssh")
        );
        assert_eq!(
            vault_get(&path, "m1", "vnc").unwrap().as_deref(),
            Some("vnc12345")
        );
        vault_set(&path, "m1", "ssh", "updated").unwrap();
        assert_eq!(
            vault_get(&path, "m1", "ssh").unwrap().as_deref(),
            Some("updated")
        );
        vault_delete(&path, "m1", "ssh").unwrap();
        assert!(vault_get(&path, "m1", "ssh").unwrap().is_none());
        assert_eq!(
            vault_get(&path, "m1", "vnc").unwrap().as_deref(),
            Some("vnc12345")
        );
        // Deleting a non-existent key is a clean no-op
        vault_delete(&path, "m1", "ssh").unwrap();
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
