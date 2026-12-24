#![allow(dead_code)]

use crate::{i18n, vnc};
use flate2::{Compress, Compression, FlushCompress};
use std::{sync::Arc, time::Duration};
use tokio::{
    io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt},
    net::TcpListener,
    sync::watch,
};
use zeroize::Zeroizing;

#[derive(Clone, Copy, Debug)]
pub struct PixelFormat {
    pub bpp: u8,
    pub depth: u8,
    pub big_endian: u8,
    pub true_color: u8,
    pub red_max: u16,
    pub green_max: u16,
    pub blue_max: u16,
    pub red_shift: u8,
    pub green_shift: u8,
    pub blue_shift: u8,
}

impl Default for PixelFormat {
    fn default() -> Self {
        Self {
            bpp: 32,
            depth: 24,
            big_endian: 0,
            true_color: 1,
            red_max: 255,
            green_max: 255,
            blue_max: 255,
            red_shift: 16,
            green_shift: 8,
            blue_shift: 0,
        }
    }
}

impl PixelFormat {
    fn to_bytes(self) -> [u8; 16] {
        let mut b = [0u8; 16];
        b[0] = self.bpp;
        b[1] = self.depth;
        b[2] = self.big_endian;
        b[3] = self.true_color;
        b[4..6].copy_from_slice(&self.red_max.to_be_bytes());
        b[6..8].copy_from_slice(&self.green_max.to_be_bytes());
        b[8..10].copy_from_slice(&self.blue_max.to_be_bytes());
        b[10] = self.red_shift;
        b[11] = self.green_shift;
        b[12] = self.blue_shift;
        b
    }

    fn from_bytes(b: &[u8; 16]) -> Self {
        Self {
            bpp: b[0],
            depth: b[1],
            big_endian: b[2],
            true_color: b[3],
            red_max: u16::from_be_bytes([b[4], b[5]]),
            green_max: u16::from_be_bytes([b[6], b[7]]),
            blue_max: u16::from_be_bytes([b[8], b[9]]),
            red_shift: b[10],
            green_shift: b[11],
            blue_shift: b[12],
        }
    }

    fn is_native_bgra(&self) -> bool {
        self.bpp == 32
            && self.big_endian == 0
            && self.true_color != 0
            && self.red_max == 255
            && self.green_max == 255
            && self.blue_max == 255
            && self.red_shift == 16
            && self.green_shift == 8
            && self.blue_shift == 0
    }
}

pub struct Frame {
    pub width: u16,
    pub height: u16,
    /// Top-down 32-bit BGRA pixels (4 bytes per pixel).
    pub bgra: Vec<u8>,
}

pub trait ScreenBackend: Send + Sync + 'static {
    fn capture(&self) -> Result<Frame, String>;
    fn pointer_event(&self, mask: u8, x: u16, y: u16, width: u16, height: u16);
    fn key_event(&self, down: bool, keysym: u32);
}

pub struct ServerHandle {
    stop: watch::Sender<bool>,
}

impl ServerHandle {
    pub fn stop(&self) {
        let _ = self.stop.send(true);
    }
}

impl Drop for ServerHandle {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(target_os = "windows")]
pub fn windows_backend() -> Result<Arc<dyn ScreenBackend>, String> {
    platform::WindowsBackend::new().map(|b| Arc::new(b) as Arc<dyn ScreenBackend>)
}

#[cfg(target_os = "windows")]
pub async fn start_windows_server(
    port: u16,
    password: Zeroizing<String>,
) -> Result<ServerHandle, String> {
    let backend = Arc::new(platform::WindowsBackend::new()?);
    start_server_with_backend(port, password, backend).await
}

pub async fn start_server_with_backend(
    port: u16,
    password: Zeroizing<String>,
    backend: Arc<dyn ScreenBackend>,
) -> Result<ServerHandle, String> {
    let listener = TcpListener::bind(("0.0.0.0", port))
        .await
        .map_err(|e| {
            i18n::tf(
                "listen_port_err",
                &[("port", &port.to_string()), ("e", &e.to_string())],
            )
        })?;
    let (stop_tx, mut stop_rx) = watch::channel(false);
    let pw = Arc::new(password);

    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = stop_rx.changed() => break,
                accepted = listener.accept() => {
                    let Ok((stream, _)) = accepted else { break };
                    let _ = stream.set_nodelay(true);
                    let pw = pw.clone();
                    let backend = backend.clone();
                    let rx = stop_rx.clone();
                    tokio::spawn(async move {
                        let _ = handle_client(stream, &pw, backend, rx).await;
                    });
                }
            }
        }
    });

    Ok(ServerHandle { stop: stop_tx })
}

pub fn compute_dirty_rect(
    prev: &[u8],
    curr: &[u8],
    width: u16,
    height: u16,
    req_x: u16,
    req_y: u16,
    req_w: u16,
    req_h: u16,
) -> Option<(u16, u16, u16, u16)> {
    let w = width as usize;
    let h = height as usize;
    if prev.len() != curr.len() || curr.len() != w * h * 4 {
        return Some((
            req_x.min(width),
            req_y.min(height),
            req_w.min(width.saturating_sub(req_x)),
            req_h.min(height.saturating_sub(req_y)),
        ));
    }
    let x0 = (req_x as usize).min(w);
    let y0 = (req_y as usize).min(h);
    let x1 = x0.saturating_add(req_w as usize).min(w);
    let y1 = y0.saturating_add(req_h as usize).min(h);
    if x0 >= x1 || y0 >= y1 {
        return None;
    }

    let mut min_x = x1;
    let mut min_y = y1;
    let mut max_x = 0usize;
    let mut max_y = 0usize;
    let mut dirty = false;

    for y in y0..y1 {
        let row_start = (y * w + x0) * 4;
        let row_end = (y * w + x1) * 4;
        if prev[row_start..row_end] == curr[row_start..row_end] {
            continue;
        }
        if !dirty {
            min_y = y;
            dirty = true;
        }
        max_y = y;
        let mut lx = x0;
        while lx < x1 {
            let off = (y * w + lx) * 4;
            if prev[off..off + 4] != curr[off..off + 4] {
                if lx < min_x {
                    min_x = lx;
                }
                break;
            }
            lx += 1;
        }
        let mut rx = x1;
        while rx > lx {
            rx -= 1;
            let off = (y * w + rx) * 4;
            if prev[off..off + 4] != curr[off..off + 4] {
                if rx > max_x {
                    max_x = rx;
                }
                break;
            }
        }
    }

    if !dirty {
        None
    } else {
        Some((
            min_x as u16,
            min_y as u16,
            (max_x - min_x + 1) as u16,
            (max_y - min_y + 1) as u16,
        ))
    }
}

fn encode_rect_pixels(
    frame: &Frame,
    pf: &PixelFormat,
    rx: u16,
    ry: u16,
    rw: u16,
    rh: u16,
    out: &mut Vec<u8>,
) {
    out.clear();
    let stride = frame.width as usize;
    let bytes_per_pixel = (pf.bpp / 8).max(1) as usize;
    out.reserve(rw as usize * rh as usize * bytes_per_pixel);

    if pf.is_native_bgra() {
        for y in ry..(ry + rh) {
            let start = (y as usize * stride + rx as usize) * 4;
            let end = start + rw as usize * 4;
            out.extend_from_slice(&frame.bgra[start..end]);
        }
        return;
    }

    for y in ry..(ry + rh) {
        for x in rx..(rx + rw) {
            let off = (y as usize * stride + x as usize) * 4;
            let b = frame.bgra[off] as u32;
            let g = frame.bgra[off + 1] as u32;
            let r = frame.bgra[off + 2] as u32;
            let rv = (r * pf.red_max as u32) / 255;
            let gv = (g * pf.green_max as u32) / 255;
            let bv = (b * pf.blue_max as u32) / 255;
            let px = (rv << pf.red_shift) | (gv << pf.green_shift) | (bv << pf.blue_shift);
            match pf.bpp {
                8 => out.push(px as u8),
                16 => {
                    let v = px as u16;
                    if pf.big_endian != 0 {
                        out.extend_from_slice(&v.to_be_bytes());
                    } else {
                        out.extend_from_slice(&v.to_le_bytes());
                    }
                }
                _ => {
                    if pf.big_endian != 0 {
                        out.extend_from_slice(&px.to_be_bytes());
                    } else {
                        out.extend_from_slice(&px.to_le_bytes());
                    }
                }
            }
        }
    }
}

fn zlib_compress_rect(compressor: &mut Compress, raw: &[u8], out: &mut Vec<u8>) -> Result<(), String> {
    out.clear();
    let before_in = compressor.total_in();
    let target_in = before_in + raw.len() as u64;
    let mut chunk = [0u8; 16384];

    loop {
        let consumed = (compressor.total_in() - before_in) as usize;
        let before_out = compressor.total_out();
        let status = compressor
            .compress(&raw[consumed..], &mut chunk, FlushCompress::Sync)
            .map_err(|e| i18n::tf("win_zlib_err", &[("e", &e.to_string())]))?;
        let produced = (compressor.total_out() - before_out) as usize;
        if produced > 0 {
            out.extend_from_slice(&chunk[..produced]);
        }
        if compressor.total_in() >= target_in && produced < chunk.len() {
            break;
        }
        if matches!(status, flate2::Status::StreamEnd) {
            break;
        }
    }
    Ok(())
}

async fn send_framebuffer_rect<S: AsyncWrite + Unpin>(
    stream: &mut S,
    frame: &Frame,
    pf: &PixelFormat,
    rect: (u16, u16, u16, u16),
    use_zlib: bool,
    compressor: &mut Compress,
    raw_buf: &mut Vec<u8>,
    z_buf: &mut Vec<u8>,
) -> Result<(), String> {
    let (rx, ry, rw, rh) = rect;
    if rw == 0 || rh == 0 {
        return Ok(());
    }
    encode_rect_pixels(frame, pf, rx, ry, rw, rh, raw_buf);

    let mut header = [0u8; 16];
    header[0] = 0; // FramebufferUpdate
    header[1] = 0;
    header[2..4].copy_from_slice(&1u16.to_be_bytes()); // 1 rect
    header[4..6].copy_from_slice(&rx.to_be_bytes());
    header[6..8].copy_from_slice(&ry.to_be_bytes());
    header[8..10].copy_from_slice(&rw.to_be_bytes());
    header[10..12].copy_from_slice(&rh.to_be_bytes());

    if use_zlib {
        header[12..16].copy_from_slice(&6i32.to_be_bytes()); // Zlib encoding
        zlib_compress_rect(compressor, raw_buf, z_buf)?;
        stream.write_all(&header).await.map_err(|e| e.to_string())?;
        stream
            .write_all(&(z_buf.len() as u32).to_be_bytes())
            .await
            .map_err(|e| e.to_string())?;
        stream.write_all(z_buf).await.map_err(|e| e.to_string())?;
    } else {
        header[12..16].copy_from_slice(&0i32.to_be_bytes()); // Raw encoding
        stream.write_all(&header).await.map_err(|e| e.to_string())?;
        stream.write_all(raw_buf).await.map_err(|e| e.to_string())?;
    }
    stream.flush().await.map_err(|e| e.to_string())?;
    Ok(())
}

pub async fn handle_client<S: AsyncRead + AsyncWrite + Unpin>(
    mut stream: S,
    password: &str,
    backend: Arc<dyn ScreenBackend>,
    mut stop: watch::Receiver<bool>,
) -> Result<(), String> {
    // 1. ProtocolVersion handshake (RFB 003.008)
    stream
        .write_all(b"RFB 003.008\n")
        .await
        .map_err(|e| e.to_string())?;
    let mut client_ver = [0u8; 12];
    tokio::time::timeout(Duration::from_secs(10), stream.read_exact(&mut client_ver))
        .await
        .map_err(|_| i18n::t("win_rfb_timeout").to_string())?
        .map_err(|e| e.to_string())?;
    if !client_ver.starts_with(b"RFB ") {
        return Err(i18n::t("win_rfb_invalid_client").into());
    }

    // 2. Security handshake: offer VNC Authentication (type 2)
    stream
        .write_all(&[1u8, 2u8])
        .await
        .map_err(|e| e.to_string())?;
    let mut sec = [0u8; 1];
    tokio::time::timeout(Duration::from_secs(10), stream.read_exact(&mut sec))
        .await
        .map_err(|_| i18n::t("vnc_auth_timeout").to_string())?
        .map_err(|e| e.to_string())?;
    if sec[0] != 2 {
        return Err(i18n::t("win_rfb_no_vnc_auth").into());
    }

    let challenge = uuid::Uuid::new_v4().into_bytes();
    stream
        .write_all(&challenge)
        .await
        .map_err(|e| e.to_string())?;
    let mut response = [0u8; 16];
    tokio::time::timeout(Duration::from_secs(30), stream.read_exact(&mut response))
        .await
        .map_err(|_| i18n::t("vnc_auth_timeout").to_string())?
        .map_err(|e| e.to_string())?;

    let expected = vnc::encrypt_vnc_challenge(password, &challenge)?;
    if response != expected {
        let reason = b"Authentication failed";
        let _ = stream.write_all(&1u32.to_be_bytes()).await;
        let _ = stream
            .write_all(&(reason.len() as u32).to_be_bytes())
            .await;
        let _ = stream.write_all(reason).await;
        let _ = stream.flush().await;
        return Err(i18n::t("vnc_wrong_password").into());
    }
    stream
        .write_all(&0u32.to_be_bytes())
        .await
        .map_err(|e| e.to_string())?;

    // 3. ClientInit & ServerInit
    let mut shared_flag = [0u8; 1];
    stream
        .read_exact(&mut shared_flag)
        .await
        .map_err(|e| e.to_string())?;

    let initial = backend.capture()?;
    let mut screen_w = initial.width;
    let mut screen_h = initial.height;
    let pf_default = PixelFormat::default();
    let name = b"VncDock";
    let mut init_msg = Vec::with_capacity(24 + name.len());
    init_msg.extend_from_slice(&screen_w.to_be_bytes());
    init_msg.extend_from_slice(&screen_h.to_be_bytes());
    init_msg.extend_from_slice(&pf_default.to_bytes());
    init_msg.extend_from_slice(&(name.len() as u32).to_be_bytes());
    init_msg.extend_from_slice(name);
    stream
        .write_all(&init_msg)
        .await
        .map_err(|e| e.to_string())?;
    stream.flush().await.map_err(|e| e.to_string())?;

    // 4. Main RFB message + frame loop
    let mut pf = pf_default;
    let mut use_zlib = false;
    let mut compressor = Compress::new(Compression::fast(), true);
    let mut prev_frame: Option<Vec<u8>> = None;
    let mut raw_buf = Vec::new();
    let mut z_buf = Vec::new();
    let mut pending_req: Option<(bool, u16, u16, u16, u16)> = None;
    let mut tick = tokio::time::interval(Duration::from_millis(33));
    let mut msg_type = [0u8; 1];

    loop {
        tokio::select! {
            _ = stop.changed() => break,
            _ = tick.tick(), if pending_req.is_some() => {
                if let Some((incremental, rx, ry, rw, rh)) = pending_req {
                    if let Ok(frame) = backend.capture() {
                        screen_w = frame.width;
                        screen_h = frame.height;
                        let dirty = if incremental {
                            match &prev_frame {
                                Some(prev) => compute_dirty_rect(prev, &frame.bgra, frame.width, frame.height, rx, ry, rw, rh),
                                None => Some((rx.min(frame.width), ry.min(frame.height), rw.min(frame.width.saturating_sub(rx)), rh.min(frame.height.saturating_sub(ry)))),
                            }
                        } else {
                            Some((rx.min(frame.width), ry.min(frame.height), rw.min(frame.width.saturating_sub(rx)), rh.min(frame.height.saturating_sub(ry))))
                        };
                        if let Some(rect) = dirty {
                            send_framebuffer_rect(&mut stream, &frame, &pf, rect, use_zlib, &mut compressor, &mut raw_buf, &mut z_buf).await?;
                            prev_frame = Some(frame.bgra);
                            pending_req = None;
                        }
                    }
                }
            }
            read_res = stream.read_exact(&mut msg_type) => {
                if read_res.is_err() {
                    break;
                }
                match msg_type[0] {
                    0 => {
                        // SetPixelFormat
                        let mut buf = [0u8; 19];
                        stream.read_exact(&mut buf).await.map_err(|e| e.to_string())?;
                        let mut pf_bytes = [0u8; 16];
                        pf_bytes.copy_from_slice(&buf[3..19]);
                        pf = PixelFormat::from_bytes(&pf_bytes);
                        prev_frame = None;
                    }
                    2 => {
                        // SetEncodings
                        let mut hdr = [0u8; 3];
                        stream.read_exact(&mut hdr).await.map_err(|e| e.to_string())?;
                        let count = u16::from_be_bytes([hdr[1], hdr[2]]) as usize;
                        let mut enc_buf = vec![0u8; count * 4];
                        stream.read_exact(&mut enc_buf).await.map_err(|e| e.to_string())?;
                        let mut supports_zlib = false;
                        for chunk in enc_buf.chunks_exact(4) {
                            let enc = i32::from_be_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
                            if enc == 6 {
                                supports_zlib = true;
                            }
                        }
                        use_zlib = supports_zlib;
                    }
                    3 => {
                        // FramebufferUpdateRequest
                        let mut buf = [0u8; 9];
                        stream.read_exact(&mut buf).await.map_err(|e| e.to_string())?;
                        let incremental = buf[0] != 0;
                        let rx = u16::from_be_bytes([buf[1], buf[2]]);
                        let ry = u16::from_be_bytes([buf[3], buf[4]]);
                        let rw = u16::from_be_bytes([buf[5], buf[6]]);
                        let rh = u16::from_be_bytes([buf[7], buf[8]]);
                        if !incremental {
                            let frame = backend.capture()?;
                            screen_w = frame.width;
                            screen_h = frame.height;
                            let rect = (
                                rx.min(frame.width),
                                ry.min(frame.height),
                                rw.min(frame.width.saturating_sub(rx)),
                                rh.min(frame.height.saturating_sub(ry)),
                            );
                            send_framebuffer_rect(&mut stream, &frame, &pf, rect, use_zlib, &mut compressor, &mut raw_buf, &mut z_buf).await?;
                            prev_frame = Some(frame.bgra);
                            pending_req = None;
                        } else {
                            pending_req = Some((true, rx, ry, rw, rh));
                        }
                    }
                    4 => {
                        // KeyEvent
                        let mut buf = [0u8; 7];
                        stream.read_exact(&mut buf).await.map_err(|e| e.to_string())?;
                        let down = buf[0] != 0;
                        let keysym = u32::from_be_bytes([buf[3], buf[4], buf[5], buf[6]]);
                        backend.key_event(down, keysym);
                    }
                    5 => {
                        // PointerEvent
                        let mut buf = [0u8; 5];
                        stream.read_exact(&mut buf).await.map_err(|e| e.to_string())?;
                        let mask = buf[0];
                        let x = u16::from_be_bytes([buf[1], buf[2]]);
                        let y = u16::from_be_bytes([buf[3], buf[4]]);
                        backend.pointer_event(mask, x, y, screen_w, screen_h);
                    }
                    6 => {
                        // ClientCutText
                        let mut buf = [0u8; 7];
                        stream.read_exact(&mut buf).await.map_err(|e| e.to_string())?;
                        let len = u32::from_be_bytes([buf[3], buf[4], buf[5], buf[6]]) as usize;
                        let capped = len.min(1024 * 1024);
                        let mut sink = vec![0u8; capped];
                        stream.read_exact(&mut sink).await.map_err(|e| e.to_string())?;
                        let mut remaining = len.saturating_sub(capped);
                        let mut tmp = [0u8; 4096];
                        while remaining > 0 {
                            let step = remaining.min(tmp.len());
                            stream.read_exact(&mut tmp[..step]).await.map_err(|e| e.to_string())?;
                            remaining -= step;
                        }
                    }
                    _ => break,
                }
            }
        }
    }

    Ok(())
}

#[cfg(target_os = "windows")]
mod platform {
    use super::{Frame, ScreenBackend};
    use std::{
        ffi::c_void,
        mem::size_of,
        sync::atomic::{AtomicU8, Ordering},
    };

    const SM_XVIRTUALSCREEN: i32 = 76;
    const SM_YVIRTUALSCREEN: i32 = 77;
    const SM_CXVIRTUALSCREEN: i32 = 78;
    const SM_CYVIRTUALSCREEN: i32 = 79;
    const SRCCOPY: u32 = 0x00CC0020;
    const BI_RGB: u32 = 0;
    const DIB_RGB_COLORS: u32 = 0;

    const INPUT_MOUSE: u32 = 0;
    const INPUT_KEYBOARD: u32 = 1;
    const MOUSEEVENTF_MOVE: u32 = 0x0001;
    const MOUSEEVENTF_LEFTDOWN: u32 = 0x0002;
    const MOUSEEVENTF_LEFTUP: u32 = 0x0004;
    const MOUSEEVENTF_RIGHTDOWN: u32 = 0x0008;
    const MOUSEEVENTF_RIGHTUP: u32 = 0x0010;
    const MOUSEEVENTF_MIDDLEDOWN: u32 = 0x0020;
    const MOUSEEVENTF_MIDDLEUP: u32 = 0x0040;
    const MOUSEEVENTF_WHEEL: u32 = 0x0800;
    const MOUSEEVENTF_VIRTUALDESK: u32 = 0x4000;
    const MOUSEEVENTF_ABSOLUTE: u32 = 0x8000;

    const KEYEVENTF_KEYUP: u32 = 0x0002;
    const KEYEVENTF_UNICODE: u32 = 0x0004;

    #[repr(C)]
    struct BitmapInfoHeader {
        bi_size: u32,
        bi_width: i32,
        bi_height: i32,
        bi_planes: u16,
        bi_bit_count: u16,
        bi_compression: u32,
        bi_size_image: u32,
        bi_x_pels_per_meter: i32,
        bi_y_pels_per_meter: i32,
        bi_clr_used: u32,
        bi_clr_important: u32,
    }

    #[repr(C)]
    struct BitmapInfo {
        bmi_header: BitmapInfoHeader,
        bmi_colors: [u32; 1],
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct MouseInput {
        dx: i32,
        dy: i32,
        mouse_data: u32,
        dw_flags: u32,
        time: u32,
        dw_extra_info: usize,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct KeybdInput {
        w_vk: u16,
        w_scan: u16,
        dw_flags: u32,
        time: u32,
        dw_extra_info: usize,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct HardwareInput {
        u_msg: u32,
        w_param_l: u16,
        w_param_h: u16,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    union InputUnion {
        mi: MouseInput,
        ki: KeybdInput,
        hi: HardwareInput,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Input {
        r#type: u32,
        u: InputUnion,
    }

    #[link(name = "user32")]
    extern "system" {
        fn GetSystemMetrics(n_index: i32) -> i32;
        fn GetDC(hwnd: *mut c_void) -> *mut c_void;
        fn ReleaseDC(hwnd: *mut c_void, hdc: *mut c_void) -> i32;
        fn SendInput(c_inputs: u32, p_inputs: *const Input, cb_size: i32) -> u32;
        fn GetAsyncKeyState(v_key: i32) -> i16;
    }

    #[link(name = "gdi32")]
    extern "system" {
        fn CreateCompatibleDC(hdc: *mut c_void) -> *mut c_void;
        fn DeleteDC(hdc: *mut c_void) -> i32;
        fn CreateCompatibleBitmap(hdc: *mut c_void, cx: i32, cy: i32) -> *mut c_void;
        fn SelectObject(hdc: *mut c_void, h: *mut c_void) -> *mut c_void;
        fn DeleteObject(ho: *mut c_void) -> i32;
        fn BitBlt(
            hdc: *mut c_void,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            hdc_src: *mut c_void,
            x1: i32,
            y1: i32,
            rop: u32,
        ) -> i32;
        fn GetDIBits(
            hdc: *mut c_void,
            hbm: *mut c_void,
            start: u32,
            c_lines: u32,
            lpv_bits: *mut c_void,
            lpbmi: *mut BitmapInfo,
            usage: u32,
        ) -> i32;
    }

    pub struct WindowsBackend {
        last_buttons: AtomicU8,
    }

    impl WindowsBackend {
        pub fn new() -> Result<Self, String> {
            let w = unsafe { GetSystemMetrics(SM_CXVIRTUALSCREEN) };
            let h = unsafe { GetSystemMetrics(SM_CYVIRTUALSCREEN) };
            if w <= 0 || h <= 0 {
                return Err(crate::i18n::t("win_screen_res_err").into());
            }
            Ok(Self {
                last_buttons: AtomicU8::new(0),
            })
        }
    }

    fn send_inputs(inputs: &[Input]) {
        if inputs.is_empty() {
            return;
        }
        unsafe {
            SendInput(inputs.len() as u32, inputs.as_ptr(), size_of::<Input>() as i32);
        }
    }

    fn modifier_held() -> bool {
        unsafe {
            (GetAsyncKeyState(0x11) < 0) // VK_CONTROL
                || (GetAsyncKeyState(0x12) < 0) // VK_MENU (Alt)
                || (GetAsyncKeyState(0x5B) < 0) // VK_LWIN
                || (GetAsyncKeyState(0x5C) < 0) // VK_RWIN
        }
    }

    fn keysym_to_vk(keysym: u32) -> Option<u16> {
        match keysym {
            0xff08 => Some(0x08), // BackSpace
            0xff09 => Some(0x09), // Tab
            0xff0d | 0xff8d => Some(0x0D), // Return / KP_Enter
            0xff1b => Some(0x1B), // Escape
            0xffff => Some(0x2E), // Delete
            0xff50 => Some(0x24), // Home
            0xff51 => Some(0x25), // Left
            0xff52 => Some(0x26), // Up
            0xff53 => Some(0x27), // Right
            0xff54 => Some(0x28), // Down
            0xff55 => Some(0x21), // Page_Up
            0xff56 => Some(0x22), // Page_Down
            0xff57 => Some(0x23), // End
            0xff63 => Some(0x2D), // Insert
            0xffbe..=0xffc9 => Some(0x70 + (keysym - 0xffbe) as u16), // F1..F12
            0xffe1 => Some(0xA0), // Shift_L
            0xffe2 => Some(0xA1), // Shift_R
            0xffe3 => Some(0xA2), // Control_L
            0xffe4 => Some(0xA3), // Control_R
            0xffe5 => Some(0x14), // Caps_Lock
            0xffe9 => Some(0xA4), // Alt_L
            0xffea => Some(0xA5), // Alt_R
            0xffeb => Some(0x5B), // Super_L
            0xffec => Some(0x5C), // Super_R
            0x0020 => Some(0x20), // Space
            _ => None,
        }
    }

    impl ScreenBackend for WindowsBackend {
        fn capture(&self) -> Result<Frame, String> {
            unsafe {
                let vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
                let vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
                let vw = GetSystemMetrics(SM_CXVIRTUALSCREEN);
                let vh = GetSystemMetrics(SM_CYVIRTUALSCREEN);
                if vw <= 0 || vh <= 0 {
                    return Err(crate::i18n::t("win_screen_res_err").into());
                }
                let width = vw.min(u16::MAX as i32) as u16;
                let height = vh.min(u16::MAX as i32) as u16;

                let screen_dc = GetDC(std::ptr::null_mut());
                if screen_dc.is_null() {
                    return Err(crate::i18n::t("win_screen_dc_err").into());
                }
                let mem_dc = CreateCompatibleDC(screen_dc);
                if mem_dc.is_null() {
                    ReleaseDC(std::ptr::null_mut(), screen_dc);
                    return Err(crate::i18n::t("win_mem_dc_err").into());
                }
                let bmp = CreateCompatibleBitmap(screen_dc, width as i32, height as i32);
                if bmp.is_null() {
                    DeleteDC(mem_dc);
                    ReleaseDC(std::ptr::null_mut(), screen_dc);
                    return Err(crate::i18n::t("win_bitmap_err").into());
                }
                let old = SelectObject(mem_dc, bmp);
                let blt_ok = BitBlt(
                    mem_dc,
                    0,
                    0,
                    width as i32,
                    height as i32,
                    screen_dc,
                    vx,
                    vy,
                    SRCCOPY,
                );

                let mut bgra = vec![0u8; width as usize * height as usize * 4];
                let mut bi = BitmapInfo {
                    bmi_header: BitmapInfoHeader {
                        bi_size: size_of::<BitmapInfoHeader>() as u32,
                        bi_width: width as i32,
                        bi_height: -(height as i32), // top-down DIB
                        bi_planes: 1,
                        bi_bit_count: 32,
                        bi_compression: BI_RGB,
                        bi_size_image: 0,
                        bi_x_pels_per_meter: 0,
                        bi_y_pels_per_meter: 0,
                        bi_clr_used: 0,
                        bi_clr_important: 0,
                    },
                    bmi_colors: [0],
                };
                let dib_ok = if blt_ok != 0 {
                    GetDIBits(
                        mem_dc,
                        bmp,
                        0,
                        height as u32,
                        bgra.as_mut_ptr() as *mut c_void,
                        &mut bi,
                        DIB_RGB_COLORS,
                    )
                } else {
                    0
                };

                SelectObject(mem_dc, old);
                DeleteObject(bmp);
                DeleteDC(mem_dc);
                ReleaseDC(std::ptr::null_mut(), screen_dc);

                if blt_ok == 0 || dib_ok == 0 {
                    return Err(crate::i18n::t("win_capture_blocked").into());
                }

                Ok(Frame {
                    width,
                    height,
                    bgra,
                })
            }
        }

        fn pointer_event(&self, mask: u8, x: u16, y: u16, width: u16, height: u16) {
            let prev = self.last_buttons.swap(mask, Ordering::Relaxed);
            let denom_x = (width as i32 - 1).max(1) as f64;
            let denom_y = (height as i32 - 1).max(1) as f64;
            let abs_x = ((x as f64 / denom_x) * 65535.0).round().clamp(0.0, 65535.0) as i32;
            let abs_y = ((y as f64 / denom_y) * 65535.0).round().clamp(0.0, 65535.0) as i32;

            let mut flags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK;
            if (mask & 1) != (prev & 1) {
                flags |= if (mask & 1) != 0 {
                    MOUSEEVENTF_LEFTDOWN
                } else {
                    MOUSEEVENTF_LEFTUP
                };
            }
            if (mask & 2) != (prev & 2) {
                flags |= if (mask & 2) != 0 {
                    MOUSEEVENTF_MIDDLEDOWN
                } else {
                    MOUSEEVENTF_MIDDLEUP
                };
            }
            if (mask & 4) != (prev & 4) {
                flags |= if (mask & 4) != 0 {
                    MOUSEEVENTF_RIGHTDOWN
                } else {
                    MOUSEEVENTF_RIGHTUP
                };
            }

            let mut inputs = Vec::with_capacity(2);
            inputs.push(Input {
                r#type: INPUT_MOUSE,
                u: InputUnion {
                    mi: MouseInput {
                        dx: abs_x,
                        dy: abs_y,
                        mouse_data: 0,
                        dw_flags: flags,
                        time: 0,
                        dw_extra_info: 0,
                    },
                },
            });

            if (mask & 8) != 0 {
                inputs.push(Input {
                    r#type: INPUT_MOUSE,
                    u: InputUnion {
                        mi: MouseInput {
                            dx: 0,
                            dy: 0,
                            mouse_data: 120u32,
                            dw_flags: MOUSEEVENTF_WHEEL,
                            time: 0,
                            dw_extra_info: 0,
                        },
                    },
                });
            } else if (mask & 16) != 0 {
                inputs.push(Input {
                    r#type: INPUT_MOUSE,
                    u: InputUnion {
                        mi: MouseInput {
                            dx: 0,
                            dy: 0,
                            mouse_data: (-120i32) as u32,
                            dw_flags: MOUSEEVENTF_WHEEL,
                            time: 0,
                            dw_extra_info: 0,
                        },
                    },
                });
            }

            send_inputs(&inputs);
        }

        fn key_event(&self, down: bool, keysym: u32) {
            let up_flag = if down { 0 } else { KEYEVENTF_KEYUP };

            if let Some(vk) = keysym_to_vk(keysym) {
                send_inputs(&[Input {
                    r#type: INPUT_KEYBOARD,
                    u: InputUnion {
                        ki: KeybdInput {
                            w_vk: vk,
                            w_scan: 0,
                            dw_flags: up_flag,
                            time: 0,
                            dw_extra_info: 0,
                        },
                    },
                }]);
                return;
            }

            // Shortcut keys when Ctrl/Alt/Win is held (e.g. Ctrl+C, Ctrl+V)
            if modifier_held() && (0x20..=0x7e).contains(&keysym) {
                let ch = (keysym as u8).to_ascii_uppercase();
                let vk = if ch.is_ascii_alphanumeric() {
                    Some(ch as u16)
                } else {
                    None
                };
                if let Some(vk) = vk {
                    send_inputs(&[Input {
                        r#type: INPUT_KEYBOARD,
                        u: InputUnion {
                            ki: KeybdInput {
                                w_vk: vk,
                                w_scan: 0,
                                dw_flags: up_flag,
                                time: 0,
                                dw_extra_info: 0,
                            },
                        },
                    }]);
                    return;
                }
            }

            // Printable ASCII or X11 Unicode keysym (0x01000000 | codepoint)
            let codepoint = if (0x20..=0x7e).contains(&keysym) {
                Some(keysym)
            } else if (keysym & 0xff00_0000) == 0x0100_0000 {
                Some(keysym & 0x00ff_ffff)
            } else {
                None
            };

            if let Some(cp) = codepoint.and_then(char::from_u32) {
                let mut utf16 = [0u16; 2];
                let slice = cp.encode_utf16(&mut utf16);
                let inputs: Vec<Input> = slice
                    .iter()
                    .map(|&unit| Input {
                        r#type: INPUT_KEYBOARD,
                        u: InputUnion {
                            ki: KeybdInput {
                                w_vk: 0,
                                w_scan: unit,
                                dw_flags: KEYEVENTF_UNICODE | up_flag,
                                time: 0,
                                dw_extra_info: 0,
                            },
                        },
                    })
                    .collect();
                send_inputs(&inputs);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct MockScreen;
    impl ScreenBackend for MockScreen {
        fn capture(&self) -> Result<Frame, String> {
            Ok(Frame {
                width: 4,
                height: 2,
                bgra: vec![0x11; 4 * 2 * 4],
            })
        }
        fn pointer_event(&self, _: u8, _: u16, _: u16, _: u16, _: u16) {}
        fn key_event(&self, _: bool, _: u32) {}
    }

    #[test]
    fn dirty_rect_detects_changed_region() {
        let prev = vec![0u8; 4 * 4 * 4];
        let mut curr = prev.clone();
        // Change pixel (2, 1)
        let off = (1 * 4 + 2) * 4;
        curr[off] = 255;
        assert_eq!(
            compute_dirty_rect(&prev, &curr, 4, 4, 0, 0, 4, 4),
            Some((2, 1, 1, 1))
        );
        assert_eq!(compute_dirty_rect(&prev, &prev, 4, 4, 0, 0, 4, 4), None);
    }

    #[tokio::test]
    async fn rfb_server_auth_and_framebuffer_update() {
        let (mut client, server) = tokio::io::duplex(4096);
        let (stop_tx, stop_rx) = watch::channel(false);
        let backend: Arc<dyn ScreenBackend> = Arc::new(MockScreen);

        let srv = tokio::spawn(async move {
            handle_client(server, "pass1234", backend, stop_rx).await
        });

        // Client verifies auth via our own vnc::verify_auth!
        vnc::verify_auth(&mut client, "pass1234").await.unwrap();

        // ClientInit
        client.write_all(&[1u8]).await.unwrap();
        // ServerInit: 24 bytes + "VncDock" (7 bytes)
        let mut init = [0u8; 31];
        client.read_exact(&mut init).await.unwrap();
        assert_eq!(u16::from_be_bytes([init[0], init[1]]), 4);
        assert_eq!(u16::from_be_bytes([init[2], init[3]]), 2);
        assert_eq!(&init[24..31], b"VncDock");

        // Request non-incremental full update with Raw encoding
        let mut req = [0u8; 10];
        req[0] = 3; // FramebufferUpdateRequest
        req[1] = 0; // non-incremental
        req[6..8].copy_from_slice(&4u16.to_be_bytes());
        req[8..10].copy_from_slice(&2u16.to_be_bytes());
        client.write_all(&req).await.unwrap();

        let mut hdr = [0u8; 16];
        client.read_exact(&mut hdr).await.unwrap();
        assert_eq!(hdr[0], 0); // FramebufferUpdate
        assert_eq!(u16::from_be_bytes([hdr[2], hdr[3]]), 1); // 1 rect
        let mut pixels = [0u8; 32];
        client.read_exact(&mut pixels).await.unwrap();
        assert!(pixels.iter().all(|&b| b == 0x11));

        let _ = stop_tx.send(true);
        drop(client);
        let _ = srv.await;
    }

    #[tokio::test]
    async fn rfb_server_rejects_wrong_password() {
        let (mut client, server) = tokio::io::duplex(4096);
        let (_stop_tx, stop_rx) = watch::channel(false);
        let backend: Arc<dyn ScreenBackend> = Arc::new(MockScreen);

        let srv = tokio::spawn(async move {
            handle_client(server, "pass1234", backend, stop_rx).await
        });

        let res = vnc::verify_auth(&mut client, "wrongpw").await;
        assert!(res.is_err());
        assert!(srv.await.unwrap().is_err());
    }
}
