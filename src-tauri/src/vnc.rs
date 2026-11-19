use des::{
    cipher::{generic_array::GenericArray, BlockEncrypt, KeyInit},
    Des,
};
use std::{fs, path::PathBuf};
use zeroize::Zeroizing;

// The TigerVNC legacy password-file format is reversible obfuscation, not storage encryption.
pub fn random_password() -> Zeroizing<String> {
    const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    let bytes = uuid::Uuid::new_v4().into_bytes();
    let s: String = bytes
        .iter()
        .take(8)
        .map(|b| ALPHABET[(*b as usize) % ALPHABET.len()] as char)
        .collect();
    Zeroizing::new(s)
}

pub fn encode_password(s: &str) -> Result<[u8; 8], String> {
    if !s.is_ascii() || s.len() > 8 || s.is_empty() {
        return Err("自动填写 VNC 密码支持 1–8 位 ASCII 字符；也可留空，在 Viewer 中输入".into());
    }
    let mut bytes = Zeroizing::new([0u8; 8]);
    bytes[..s.len()].copy_from_slice(s.as_bytes());
    // VNC's d3des uses reversed bit order within each key byte.
    let key = [23u8, 82, 107, 6, 35, 78, 88, 7].map(u8::reverse_bits);
    let cipher = Des::new_from_slice(&key).unwrap();
    let mut block = GenericArray::clone_from_slice(bytes.as_ref());
    cipher.encrypt_block(&mut block);
    let mut out = [0; 8];
    out.copy_from_slice(&block);
    Ok(out)
}
pub struct PasswordFile {
    pub path: PathBuf,
    _dir: tempfile::TempDir,
}
impl PasswordFile {
    pub fn new(secret: &str) -> Result<Self, String> {
        let encoded = encode_password(secret)?;
        let dir = tempfile::Builder::new()
            .prefix("desklink-vnc-")
            .tempdir()
            .map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(dir.path(), fs::Permissions::from_mode(0o700))
                .map_err(|e| e.to_string())?;
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            let output = std::process::Command::new("whoami.exe")
                .args(["/user", "/fo", "csv", "/nh"])
                .creation_flags(0x08000000)
                .output()
                .map_err(|e| e.to_string())?;
            let text = String::from_utf8_lossy(&output.stdout);
            let sid = text
                .trim()
                .rsplit(',')
                .next()
                .unwrap_or("")
                .trim_matches('"');
            if !sid.starts_with("S-1-")
                || !sid
                    .chars()
                    .all(|c| c.is_ascii_digit() || c == 'S' || c == '-')
            {
                return Err("无法确认本机用户，不能创建密码临时文件；请留空 VNC 密码".into());
            }
            let result = std::process::Command::new("icacls.exe")
                .arg(dir.path())
                .args(["/inheritance:r", "/grant:r", &format!("*{sid}:(OI)(CI)F")])
                .creation_flags(0x08000000)
                .output()
                .map_err(|e| e.to_string())?;
            if !result.status.success() {
                return Err("无法限制密码临时文件权限；请留空 VNC 密码".into());
            }
        }
        let path = dir.path().join("passwd");
        fs::write(&path, encoded).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&path, fs::Permissions::from_mode(0o600))
                .map_err(|e| e.to_string())?;
        }
        Ok(Self { path, _dir: dir })
    }
}
pub async fn check_banner<S: tokio::io::AsyncRead + Unpin>(stream: &mut S) -> Result<(), String> {
    use tokio::io::AsyncReadExt;
    let mut banner = [0u8; 12];
    tokio::time::timeout(
        std::time::Duration::from_secs(5),
        stream.read_exact(&mut banner),
    )
    .await
    .map_err(|_| "VNC 端口没有响应，请检查远端服务".to_string())?
    .map_err(|e| format!("读取 VNC 响应失败：{e}"))?;
    if !banner.starts_with(b"RFB ") || banner[11] != b'\n' {
        return Err("目标端口不是 VNC 服务".into());
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn password_validation() {
        assert!(encode_password("123456789").is_err());
        assert!(encode_password("密码").is_err());
        assert_eq!(
            encode_password("password").unwrap(),
            [0xdb, 0xd8, 0x3c, 0xfd, 0x72, 0x7a, 0x14, 0x58]
        );
        let rp = random_password();
        assert_eq!(rp.len(), 8);
        assert!(encode_password(&rp).is_ok());
    }
    #[tokio::test]
    async fn checks_real_rfb_banner() {
        let mut good = &b"RFB 003.008\n"[..];
        assert!(check_banner(&mut good).await.is_ok());
        let mut bad = &b"HTTP/1.1 200"[..];
        assert!(check_banner(&mut bad).await.is_err());
    }
}

#[cfg(test)]
mod integration_tests {
    use super::*;
    #[test]
    #[ignore]
    fn private_password_file_lifecycle() {
        let f = PasswordFile::new("test1234").unwrap();
        let path = f.path.clone();
        assert_eq!(fs::read(&path).unwrap().len(), 8);
        drop(f);
        assert!(!path.exists());
    }
}
