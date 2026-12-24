//! Cross-platform UTF-8 text clipboard helper (zero external crates).

const MAX_CLIPBOARD_BYTES: usize = 256 * 1024;

pub fn get_text() -> Option<String> {
    let text = platform::get_text()?;
    if text.len() > MAX_CLIPBOARD_BYTES {
        None
    } else {
        Some(text)
    }
}

pub fn set_text(text: &str) -> Result<(), String> {
    if text.len() > MAX_CLIPBOARD_BYTES {
        return Err("clipboard text too large".into());
    }
    platform::set_text(text)
}

#[cfg(target_os = "windows")]
mod platform {
    use std::ffi::c_void;

    const CF_UNICODETEXT: u32 = 13;
    const GMEM_MOVEABLE: u32 = 0x0002;

    #[link(name = "user32")]
    extern "system" {
        fn OpenClipboard(hwnd_new_owner: *mut c_void) -> i32;
        fn CloseClipboard() -> i32;
        fn EmptyClipboard() -> i32;
        fn GetClipboardData(u_format: u32) -> *mut c_void;
        fn SetClipboardData(u_format: u32, h_mem: *mut c_void) -> *mut c_void;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GlobalAlloc(u_flags: u32, dw_bytes: usize) -> *mut c_void;
        fn GlobalLock(h_mem: *mut c_void) -> *mut c_void;
        fn GlobalUnlock(h_mem: *mut c_void) -> i32;
        fn GlobalFree(h_mem: *mut c_void) -> *mut c_void;
    }

    pub fn get_text() -> Option<String> {
        unsafe {
            if OpenClipboard(std::ptr::null_mut()) == 0 {
                return None;
            }
            let handle = GetClipboardData(CF_UNICODETEXT);
            let result = if !handle.is_null() {
                let ptr = GlobalLock(handle) as *const u16;
                let s = if !ptr.is_null() {
                    let mut len = 0usize;
                    while *ptr.add(len) != 0 && len < 131_072 {
                        len += 1;
                    }
                    let slice = std::slice::from_raw_parts(ptr, len);
                    let decoded = String::from_utf16_lossy(slice);
                    GlobalUnlock(handle);
                    Some(decoded)
                } else {
                    None
                };
                s
            } else {
                None
            };
            CloseClipboard();
            result
        }
    }

    pub fn set_text(text: &str) -> Result<(), String> {
        let mut wide: Vec<u16> = text.encode_utf16().collect();
        wide.push(0);
        let byte_len = wide.len() * 2;
        unsafe {
            if OpenClipboard(std::ptr::null_mut()) == 0 {
                return Err("OpenClipboard failed".into());
            }
            if EmptyClipboard() == 0 {
                CloseClipboard();
                return Err("EmptyClipboard failed".into());
            }
            let h_mem = GlobalAlloc(GMEM_MOVEABLE, byte_len);
            if h_mem.is_null() {
                CloseClipboard();
                return Err("GlobalAlloc failed".into());
            }
            let dst = GlobalLock(h_mem) as *mut u16;
            if dst.is_null() {
                GlobalFree(h_mem);
                CloseClipboard();
                return Err("GlobalLock failed".into());
            }
            std::ptr::copy_nonoverlapping(wide.as_ptr(), dst, wide.len());
            GlobalUnlock(h_mem);
            if SetClipboardData(CF_UNICODETEXT, h_mem).is_null() {
                GlobalFree(h_mem);
                CloseClipboard();
                return Err("SetClipboardData failed".into());
            }
            CloseClipboard();
            Ok(())
        }
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use std::io::Write;
    use std::process::{Command, Stdio};

    pub fn get_text() -> Option<String> {
        let out = Command::new("pbpaste")
            .env("LANG", "en_US.UTF-8")
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output()
            .ok()?;
        if !out.status.success() {
            return None;
        }
        String::from_utf8(out.stdout).ok()
    }

    pub fn set_text(text: &str) -> Result<(), String> {
        let mut child = Command::new("pbcopy")
            .env("LANG", "en_US.UTF-8")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| e.to_string())?;
        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(text.as_bytes());
        }
        let status = child.wait().map_err(|e| e.to_string())?;
        if status.success() {
            Ok(())
        } else {
            Err("pbcopy failed".into())
        }
    }
}

#[cfg(target_os = "linux")]
mod platform {
    use std::io::Write;
    use std::process::{Command, Stdio};

    fn run_read(cmd: &str, args: &[&str]) -> Option<String> {
        let out = Command::new(cmd)
            .args(args)
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output()
            .ok()?;
        if !out.status.success() {
            return None;
        }
        String::from_utf8(out.stdout).ok()
    }

    fn run_write(cmd: &str, args: &[&str], text: &str) -> Result<(), String> {
        let mut child = Command::new(cmd)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| e.to_string())?;
        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(text.as_bytes());
        }
        let status = child.wait().map_err(|e| e.to_string())?;
        if status.success() {
            Ok(())
        } else {
            Err(format!("{cmd} failed"))
        }
    }

    pub fn get_text() -> Option<String> {
        let is_wayland = std::env::var("XDG_SESSION_TYPE")
            .map(|v| v.eq_ignore_ascii_case("wayland"))
            .unwrap_or(false);
        if is_wayland {
            if let Some(t) = run_read("wl-paste", &["--no-newline"]) {
                return Some(t);
            }
        }
        run_read("xclip", &["-selection", "clipboard", "-o"])
            .or_else(|| run_read("xsel", &["--clipboard", "--output"]))
            .or_else(|| run_read("wl-paste", &["--no-newline"]))
    }

    pub fn set_text(text: &str) -> Result<(), String> {
        let is_wayland = std::env::var("XDG_SESSION_TYPE")
            .map(|v| v.eq_ignore_ascii_case("wayland"))
            .unwrap_or(false);
        if is_wayland && run_write("wl-copy", &[], text).is_ok() {
            return Ok(());
        }
        run_write("xclip", &["-selection", "clipboard", "-i"], text)
            .or_else(|_| run_write("xsel", &["--clipboard", "--input"], text))
            .or_else(|_| run_write("wl-copy", &[], text))
    }
}
