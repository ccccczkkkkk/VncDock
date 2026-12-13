use crate::i18n;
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
        return Err(i18n::t("vnc_pw_format").into());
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
            .prefix("vncdock-vnc-")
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
    .map_err(|_| i18n::t("vnc_no_response").to_string())?
    .map_err(|e| i18n::tf("vnc_read_err", &[("e", &e.to_string())]))?;
    if !banner.starts_with(b"RFB ") || banner[11] != b'\n' {
        return Err(i18n::t("vnc_not_rfb").into());
    }
    Ok(())
}

pub fn encrypt_vnc_challenge(secret: &str, challenge: &[u8; 16]) -> Result<[u8; 16], String> {
    if !secret.is_ascii() || secret.len() > 8 || secret.is_empty() {
        return Err(i18n::t("vnc_pw_format_short").into());
    }
    let mut key = Zeroizing::new([0u8; 8]);
    key[..secret.len()].copy_from_slice(secret.as_bytes());
    for b in key.iter_mut() {
        *b = b.reverse_bits();
    }
    let cipher = Des::new_from_slice(key.as_ref()).unwrap();
    let mut out = [0u8; 16];
    let mut b1 = GenericArray::clone_from_slice(&challenge[0..8]);
    let mut b2 = GenericArray::clone_from_slice(&challenge[8..16]);
    cipher.encrypt_block(&mut b1);
    cipher.encrypt_block(&mut b2);
    out[0..8].copy_from_slice(&b1);
    out[8..16].copy_from_slice(&b2);
    Ok(out)
}

pub async fn verify_auth<S: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin>(
    stream: &mut S,
    secret: &str,
) -> Result<(), String> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let io_timeout = std::time::Duration::from_secs(5);

    let mut banner = [0u8; 12];
    tokio::time::timeout(io_timeout, stream.read_exact(&mut banner))
        .await
        .map_err(|_| i18n::t("vnc_no_response").to_string())?
        .map_err(|e| i18n::tf("vnc_read_err", &[("e", &e.to_string())]))?;
    if !banner.starts_with(b"RFB ") || banner[11] != b'\n' {
        return Err(i18n::t("vnc_not_rfb").into());
    }

    if secret.is_empty() {
        return Ok(());
    }

    let minor: u32 = std::str::from_utf8(&banner[8..11])
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(8);
    let (client_ver, proto): (&[u8; 12], u8) = if minor >= 8 {
        (b"RFB 003.008\n", 8)
    } else if minor == 7 {
        (b"RFB 003.007\n", 7)
    } else {
        (b"RFB 003.003\n", 3)
    };

    tokio::time::timeout(io_timeout, stream.write_all(client_ver))
        .await
        .map_err(|_| i18n::t("vnc_handshake_timeout").to_string())?
        .map_err(|e| i18n::tf("vnc_handshake_err", &[("e", &e.to_string())]))?;

    let sec_type: u32 = if proto >= 7 {
        let mut count = [0u8; 1];
        tokio::time::timeout(io_timeout, stream.read_exact(&mut count))
            .await
            .map_err(|_| i18n::t("vnc_auth_timeout").to_string())?
            .map_err(|e| i18n::tf("vnc_handshake_err", &[("e", &e.to_string())]))?;
        if count[0] == 0 {
            return Err(i18n::t("vnc_auth_rejected").into());
        }
        let mut types = vec![0u8; count[0] as usize];
        tokio::time::timeout(io_timeout, stream.read_exact(&mut types))
            .await
            .map_err(|_| i18n::t("vnc_auth_timeout").to_string())?
            .map_err(|e| i18n::tf("vnc_handshake_err", &[("e", &e.to_string())]))?;
        if types.contains(&2) {
            tokio::time::timeout(io_timeout, stream.write_all(&[2u8]))
                .await
                .map_err(|_| i18n::t("vnc_auth_timeout").to_string())?
                .map_err(|e| i18n::tf("vnc_handshake_err", &[("e", &e.to_string())]))?;
            2
        } else if types.contains(&1) {
            tokio::time::timeout(io_timeout, stream.write_all(&[1u8]))
                .await
                .map_err(|_| i18n::t("vnc_auth_timeout").to_string())?
                .map_err(|e| i18n::tf("vnc_handshake_err", &[("e", &e.to_string())]))?;
            1
        } else {
            return Ok(());
        }
    } else {
        let mut buf = [0u8; 4];
        tokio::time::timeout(io_timeout, stream.read_exact(&mut buf))
            .await
            .map_err(|_| i18n::t("vnc_auth_timeout").to_string())?
            .map_err(|e| i18n::tf("vnc_handshake_err", &[("e", &e.to_string())]))?;
        u32::from_be_bytes(buf)
    };

    match sec_type {
        0 => Err(i18n::t("vnc_auth_rejected").into()),
        1 => {
            if proto >= 8 {
                let mut res = [0u8; 4];
                tokio::time::timeout(io_timeout, stream.read_exact(&mut res))
                    .await
                    .map_err(|_| i18n::t("vnc_auth_timeout").to_string())?
                    .map_err(|e| i18n::tf("vnc_handshake_err", &[("e", &e.to_string())]))?;
                if u32::from_be_bytes(res) != 0 {
                    return Err(i18n::t("vnc_auth_failed").into());
                }
            }
            Ok(())
        }
        2 => {
            let mut challenge = [0u8; 16];
            tokio::time::timeout(io_timeout, stream.read_exact(&mut challenge))
                .await
                .map_err(|_| i18n::t("vnc_auth_timeout").to_string())?
                .map_err(|e| i18n::tf("vnc_handshake_err", &[("e", &e.to_string())]))?;
            let response = encrypt_vnc_challenge(secret, &challenge)?;
            tokio::time::timeout(io_timeout, stream.write_all(&response))
                .await
                .map_err(|_| i18n::t("vnc_auth_timeout").to_string())?
                .map_err(|e| i18n::tf("vnc_handshake_err", &[("e", &e.to_string())]))?;
            let mut res = [0u8; 4];
            tokio::time::timeout(io_timeout, stream.read_exact(&mut res))
                .await
                .map_err(|_| i18n::t("vnc_auth_timeout").to_string())?
                .map_err(|e| i18n::tf("vnc_handshake_err", &[("e", &e.to_string())]))?;
            if u32::from_be_bytes(res) != 0 {
                return Err(i18n::t("vnc_wrong_password").into());
            }
            Ok(())
        }
        _ => Ok(()),
    }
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
    #[tokio::test]
    async fn verifies_vnc_password_handshake() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let challenge = [1u8, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
        let expected = encrypt_vnc_challenge("secret88", &challenge).unwrap();

        for (attempt, should_pass) in [("secret88", true), ("wrongpw", false)] {
            let (mut client, mut server) = tokio::io::duplex(256);
            let srv = tokio::spawn(async move {
                server.write_all(b"RFB 003.008\n").await.unwrap();
                let mut ver = [0u8; 12];
                server.read_exact(&mut ver).await.unwrap();
                server.write_all(&[1u8, 2u8]).await.unwrap();
                let mut chosen = [0u8; 1];
                server.read_exact(&mut chosen).await.unwrap();
                assert_eq!(chosen[0], 2);
                server.write_all(&challenge).await.unwrap();
                let mut resp = [0u8; 16];
                server.read_exact(&mut resp).await.unwrap();
                let status: u32 = if resp == expected { 0 } else { 1 };
                server.write_all(&status.to_be_bytes()).await.unwrap();
            });
            let res = verify_auth(&mut client, attempt).await;
            srv.await.unwrap();
            assert_eq!(res.is_ok(), should_pass);
        }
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
