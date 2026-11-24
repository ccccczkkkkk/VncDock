use std::{env, fs, path::PathBuf};

fn main() {
    println!("cargo:rerun-if-env-changed=VNCDOCK_EMBED_VIEWER");
    println!("cargo:rerun-if-env-changed=DESKLINK_EMBED_VIEWER");
    println!("cargo:rerun-if-changed=vendor/tigervnc/vncviewer.exe");
    println!("cargo:rerun-if-changed=vendor/tigervnc/vncviewer");

    let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let default_name = if target_os == "windows" {
        "vncviewer.exe"
    } else {
        "vncviewer"
    };

    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let candidate = env::var_os("VNCDOCK_EMBED_VIEWER")
        .filter(|v| !v.is_empty())
        .or_else(|| env::var_os("DESKLINK_EMBED_VIEWER").filter(|v| !v.is_empty()))
        .map(PathBuf::from)
        .filter(|p| p.is_file())
        .or_else(|| {
            let p = manifest_dir
                .join("vendor")
                .join("tigervnc")
                .join(default_name);
            p.is_file().then_some(p)
        });

    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let gen_path = out_dir.join("embedded_viewer.rs");

    let code = if let Some(path) = candidate {
        let abs = fs::canonicalize(&path).unwrap_or(path);
        println!("cargo:rerun-if-changed={}", abs.display());
        let name = abs
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(default_name);
        format!(
            "pub const EMBEDDED_VIEWER_NAME: &str = {name:?};\npub const EMBEDDED_VIEWER: Option<&[u8]> = Some(include_bytes!({abs:?}));\n",
            name = name,
            abs = abs.to_string_lossy()
        )
    } else {
        format!(
            "pub const EMBEDDED_VIEWER_NAME: &str = {default_name:?};\npub const EMBEDDED_VIEWER: Option<&[u8]> = None;\n",
        )
    };

    fs::write(&gen_path, code).expect("failed to write embedded_viewer.rs");
    tauri_build::build()
}
