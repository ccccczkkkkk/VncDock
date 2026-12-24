use crate::{
    clipboard, i18n,
    stream_proto::{
        self, ServerHello, StreamConfigUpdate, MSG_CLIPBOARD_TEXT, MSG_ERROR, MSG_KEY_EVENT,
        MSG_PING, MSG_POINTER_EVENT, MSG_PONG, MSG_REQUEST_KEYFRAME, MSG_SERVER_HELLO,
        MSG_SET_STREAM_CONFIG, MSG_VIDEO_FRAME,
    },
    win_vnc::{Frame, ScreenBackend},
};
use openh264::{
    encoder::{Encoder, EncoderConfig, FrameType, UsageType},
    formats::YUVSlices,
    OpenH264API,
};
use std::{
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::{
    io::{AsyncRead, AsyncWrite},
    net::TcpListener,
    sync::watch,
};
use zeroize::Zeroizing;

pub struct StreamHostHandle {
    stop: watch::Sender<bool>,
}

impl StreamHostHandle {
    pub fn stop(&self) {
        let _ = self.stop.send(true);
    }
}

impl Drop for StreamHostHandle {
    fn drop(&mut self) {
        self.stop();
    }
}

pub fn default_backend() -> Result<Arc<dyn ScreenBackend>, String> {
    #[cfg(target_os = "windows")]
    {
        crate::win_vnc::windows_backend()
    }
    #[cfg(target_os = "macos")]
    {
        Ok(Arc::new(macos_platform::MacOsBackend::new()))
    }
    #[cfg(target_os = "linux")]
    {
        Ok(Arc::new(linux_platform::LinuxX11Backend::new()?))
    }
}

pub async fn start_stream_host(
    port: u16,
    password: Zeroizing<String>,
) -> Result<StreamHostHandle, String> {
    let backend = default_backend()?;
    // Verify capture works before binding so errors surface immediately
    let _ = backend.capture()?;

    let listener = TcpListener::bind(("0.0.0.0", port))
        .await
        .map_err(|e| {
            i18n::tf(
                "listen_port_err",
                &[("port", &port.to_string()), ("e", &e.to_string())],
            )
        })?;
    let (stop_tx, mut stop_rx) = watch::channel(false);

    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = stop_rx.changed() => {
                    if *stop_rx.borrow() {
                        break;
                    }
                }
                accepted = listener.accept() => {
                    let Ok((stream, _addr)) = accepted else { break };
                    let _ = stream.set_nodelay(true);
                    let pw = password.clone();
                    let be = backend.clone();
                    let mut conn_stop = stop_rx.clone();
                    tokio::spawn(async move {
                        let _ = serve_connection(stream, pw, be, &mut conn_stop).await;
                    });
                }
            }
        }
    });

    Ok(StreamHostHandle { stop: stop_tx })
}

fn build_encoder(bitrate_kbps: u32, fps: u8) -> Result<Encoder, String> {
    let cfg = EncoderConfig::new()
        .set_bitrate_bps(bitrate_kbps.clamp(250, 20_000) * 1000)
        .max_frame_rate(fps.clamp(5, 60) as f32)
        .usage_type(UsageType::ScreenContentRealTime)
        .enable_skip_frame(false);
    Encoder::with_api_config(OpenH264API::from_source(), cfg)
        .map_err(|e| format!("OpenH264 encoder init failed: {e}"))
}

pub async fn serve_connection<S: AsyncRead + AsyncWrite + Unpin + Send + 'static>(
    mut stream: S,
    password: Zeroizing<String>,
    backend: Arc<dyn ScreenBackend>,
    stop_rx: &mut watch::Receiver<bool>,
) -> Result<(), String> {
    stream_proto::server_handshake(&mut stream, &password).await?;

    let initial = backend.capture()?;
    let mut screen_w = initial.width;
    let mut screen_h = initial.height;
    let mut fps: u8 = 20;
    let mut bitrate_kbps: u32 = 2000;

    let hello = ServerHello {
        width: screen_w & !1,
        height: screen_h & !1,
        fps,
        codec: "h264".into(),
    };
    let hello_bytes = serde_json::to_vec(&hello).map_err(|e| e.to_string())?;
    stream_proto::write_frame(&mut stream, MSG_SERVER_HELLO, &hello_bytes).await?;

    // Split stream so `read_frame` runs in its own task and is never cancelled mid-read by `select!`.
    let (mut reader, mut writer) = tokio::io::split(stream);
    let (cmd_tx, mut cmd_rx) = tokio::sync::mpsc::channel::<(u8, Vec<u8>)>(64);
    let reader_task = tokio::spawn(async move {
        while let Ok(frame) = stream_proto::read_frame(&mut reader).await {
            if cmd_tx.send(frame).await.is_err() {
                break;
            }
        }
    });

    let mut encoder = build_encoder(bitrate_kbps, fps)?;
    let mut force_keyframe = true;
    let mut prev_bgra: Option<Vec<u8>> = None;
    let mut yuv_buf: Vec<u8> = Vec::new();
    let mut enc_dims: (usize, usize) = (0, 0);
    let mut consecutive_capture_errs: u8 = 0;
    let mut last_clipboard: Option<String> = clipboard::get_text();
    let started = Instant::now();
    let mut tick = tokio::time::interval(Duration::from_millis((1000 / fps.max(1) as u64).max(16)));
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    let mut clip_tick = tokio::time::interval(Duration::from_millis(750));
    clip_tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

    let res: Result<(), String> = loop {
        tokio::select! {
            _ = stop_rx.changed() => {
                if *stop_rx.borrow() {
                    break Ok(());
                }
            }
            _ = clip_tick.tick() => {
                if let Some(text) = clipboard::get_text() {
                    if !text.is_empty() && last_clipboard.as_deref() != Some(text.as_str()) {
                        last_clipboard = Some(text.clone());
                        if let Err(e) = stream_proto::write_frame(&mut writer, MSG_CLIPBOARD_TEXT, text.as_bytes()).await {
                            break Err(e);
                        }
                    }
                }
            }
            _ = tick.tick() => {
                let frame = match backend.capture() {
                    Ok(f) => {
                        consecutive_capture_errs = 0;
                        f
                    }
                    Err(e) => {
                        consecutive_capture_errs = consecutive_capture_errs.saturating_add(1);
                        if consecutive_capture_errs >= 5 {
                            let _ = stream_proto::write_frame(&mut writer, MSG_ERROR, e.as_bytes()).await;
                            break Ok(());
                        }
                        continue;
                    }
                };
                screen_w = frame.width;
                screen_h = frame.height;
                let unchanged = !force_keyframe
                    && prev_bgra
                        .as_ref()
                        .is_some_and(|p| p.len() == frame.bgra.len() && *p == frame.bgra);
                if unchanged {
                    continue;
                }

                let (ew, eh) = stream_proto::bgra_to_yuv420p(
                    &frame.bgra,
                    frame.width as usize,
                    frame.height as usize,
                    &mut yuv_buf,
                );
                if ew == 0 || eh == 0 {
                    continue;
                }
                if enc_dims != (ew, eh) {
                    encoder = match build_encoder(bitrate_kbps, fps) {
                        Ok(enc) => enc,
                        Err(e) => {
                            let _ = stream_proto::write_frame(&mut writer, MSG_ERROR, e.as_bytes()).await;
                            break Err(e);
                        }
                    };
                    enc_dims = (ew, eh);
                    force_keyframe = true;
                }
                if force_keyframe {
                    encoder.force_intra_frame();
                }

                let encoded: Result<(Vec<u8>, bool), String> = {
                    let y_len = ew * eh;
                    let uv_len = (ew / 2) * (eh / 2);
                    let y = &yuv_buf[0..y_len];
                    let u = &yuv_buf[y_len..y_len + uv_len];
                    let v = &yuv_buf[y_len + uv_len..y_len + uv_len * 2];
                    let yuv = YUVSlices::new((y, u, v), (ew, eh), (ew, ew / 2, ew / 2));

                    encoder
                        .encode(&yuv)
                        .map(|bitstream| {
                            let annexb = bitstream.to_vec();
                            let is_key =
                                matches!(bitstream.frame_type(), FrameType::IDR | FrameType::I);
                            (annexb, is_key)
                        })
                        .map_err(|e| format!("H.264 encode failed: {e}"))
                };
                let encoded = match encoded {
                    Ok(v) => v,
                    Err(msg) => {
                        let _ = stream_proto::write_frame(&mut writer, MSG_ERROR, msg.as_bytes()).await;
                        break Err(msg);
                    }
                };
                if !encoded.0.is_empty() {
                    let ts_us = started.elapsed().as_micros() as u64;
                    let payload = stream_proto::encode_video_frame(
                        encoded.1,
                        ts_us,
                        ew as u16,
                        eh as u16,
                        &encoded.0,
                    );
                    if let Err(e) = stream_proto::write_frame(&mut writer, MSG_VIDEO_FRAME, &payload).await {
                        break Err(e);
                    }
                    force_keyframe = false;
                }
                prev_bgra = Some(frame.bgra);
            }
            incoming = cmd_rx.recv() => {
                let Some((msg_type, payload)) = incoming else {
                    break Ok(());
                };
                match msg_type {
                    MSG_POINTER_EVENT => {
                        if let Some((mut mask, x, y, wheel)) = stream_proto::decode_pointer_event(&payload) {
                            if wheel > 0 {
                                mask |= 0x08;
                            } else if wheel < 0 {
                                mask |= 0x10;
                            }
                            backend.pointer_event(mask, x, y, screen_w, screen_h);
                        }
                    }
                    MSG_KEY_EVENT => {
                        if let Some((down, keysym)) = stream_proto::decode_key_event(&payload) {
                            backend.key_event(down, keysym);
                        }
                    }
                    MSG_REQUEST_KEYFRAME => {
                        force_keyframe = true;
                    }
                    MSG_CLIPBOARD_TEXT => {
                        if let Ok(text) = std::str::from_utf8(&payload) {
                            if !text.is_empty() {
                                last_clipboard = Some(text.to_string());
                                let _ = clipboard::set_text(text);
                            }
                        }
                    }
                    MSG_PING => {
                        if let Err(e) = stream_proto::write_frame(&mut writer, MSG_PONG, &payload).await {
                            break Err(e);
                        }
                    }
                    MSG_SET_STREAM_CONFIG => {
                        if let Ok(cfg) = serde_json::from_slice::<StreamConfigUpdate>(&payload) {
                            if let Some(new_fps) = cfg.fps {
                                fps = new_fps.clamp(5, 60);
                                tick = tokio::time::interval(Duration::from_millis((1000 / fps as u64).max(16)));
                                tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
                            }
                            if let Some(new_br) = cfg.bitrate_kbps {
                                bitrate_kbps = new_br.clamp(250, 20_000);
                                encoder = match build_encoder(bitrate_kbps, fps) {
                                    Ok(enc) => enc,
                                    Err(e) => break Err(e),
                                };
                                force_keyframe = true;
                            }
                        }
                    }
                    _ => {}
                }
            }
        }
    };

    reader_task.abort();
    res
}

#[cfg(target_os = "macos")]
mod macos_platform {
    use super::{Frame, ScreenBackend};
    use std::{
        ffi::c_void,
        sync::atomic::{AtomicU8, Ordering},
    };

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct CGPoint {
        x: f64,
        y: f64,
    }

    const K_CG_HID_EVENT_TAP: u32 = 0;
    const K_CG_EVENT_LEFT_MOUSE_DOWN: u32 = 1;
    const K_CG_EVENT_LEFT_MOUSE_UP: u32 = 2;
    const K_CG_EVENT_RIGHT_MOUSE_DOWN: u32 = 3;
    const K_CG_EVENT_RIGHT_MOUSE_UP: u32 = 4;
    const K_CG_EVENT_MOUSE_MOVED: u32 = 5;
    const K_CG_EVENT_LEFT_MOUSE_DRAGGED: u32 = 6;
    const K_CG_EVENT_RIGHT_MOUSE_DRAGGED: u32 = 7;
    const K_CG_EVENT_OTHER_MOUSE_DOWN: u32 = 25;
    const K_CG_EVENT_OTHER_MOUSE_UP: u32 = 26;
    const K_CG_MOUSE_BUTTON_LEFT: u32 = 0;
    const K_CG_MOUSE_BUTTON_RIGHT: u32 = 1;
    const K_CG_MOUSE_BUTTON_CENTER: u32 = 2;
    const K_CG_SCROLL_EVENT_UNIT_LINE: u32 = 1;

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGMainDisplayID() -> u32;
        fn CGDisplayPixelsWide(display: u32) -> usize;
        fn CGDisplayPixelsHigh(display: u32) -> usize;
        fn CGDisplayCreateImage(display: u32) -> *mut c_void;
        fn CGImageGetWidth(image: *mut c_void) -> usize;
        fn CGImageGetHeight(image: *mut c_void) -> usize;
        fn CGImageGetBytesPerRow(image: *mut c_void) -> usize;
        fn CGImageGetDataProvider(image: *mut c_void) -> *mut c_void;
        fn CGDataProviderCopyData(provider: *mut c_void) -> *mut c_void;
        fn CGEventCreateMouseEvent(
            source: *mut c_void,
            mouse_type: u32,
            mouse_cursor_position: CGPoint,
            mouse_button: u32,
        ) -> *mut c_void;
        fn CGEventCreateScrollWheelEvent(
            source: *mut c_void,
            units: u32,
            wheel_count: u32,
            wheel1: i32,
        ) -> *mut c_void;
        fn CGEventCreateKeyboardEvent(
            source: *mut c_void,
            virtual_key: u16,
            key_down: bool,
        ) -> *mut c_void;
        fn CGEventPost(tap: u32, event: *mut c_void);
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFDataGetBytePtr(the_data: *mut c_void) -> *const u8;
        fn CFDataGetLength(the_data: *mut c_void) -> isize;
        fn CFRelease(cf: *mut c_void);
    }

    pub struct MacOsBackend {
        prev_mask: AtomicU8,
    }

    impl MacOsBackend {
        pub fn new() -> Self {
            Self {
                prev_mask: AtomicU8::new(0),
            }
        }
    }

    fn keysym_to_mac_keycode(keysym: u32) -> Option<u16> {
        match keysym {
            0x0061 | 0x0041 => Some(0x00), // a/A
            0x0073 | 0x0053 => Some(0x01), // s/S
            0x0064 | 0x0044 => Some(0x02), // d/D
            0x0066 | 0x0046 => Some(0x03), // f/F
            0x0068 | 0x0048 => Some(0x04), // h/H
            0x0067 | 0x0047 => Some(0x05), // g/G
            0x007a | 0x005a => Some(0x06), // z/Z
            0x0078 | 0x0058 => Some(0x07), // x/X
            0x0063 | 0x0043 => Some(0x08), // c/C
            0x0076 | 0x0056 => Some(0x09), // v/V
            0x0062 | 0x0042 => Some(0x0B), // b/B
            0x0071 | 0x0051 => Some(0x0C), // q/Q
            0x0077 | 0x0057 => Some(0x0D), // w/W
            0x0065 | 0x0045 => Some(0x0E), // e/E
            0x0072 | 0x0052 => Some(0x0F), // r/R
            0x0079 | 0x0059 => Some(0x10), // y/Y
            0x0074 | 0x0054 => Some(0x11), // t/T
            0x0031 | 0x0021 => Some(0x12), // 1
            0x0032 | 0x0040 => Some(0x13), // 2
            0x0033 | 0x0023 => Some(0x14), // 3
            0x0034 | 0x0024 => Some(0x15), // 4
            0x0036 | 0x005e => Some(0x16), // 6
            0x0035 | 0x0025 => Some(0x17), // 5
            0x003d | 0x002b => Some(0x18), // =
            0x0039 | 0x0028 => Some(0x19), // 9
            0x0037 | 0x0026 => Some(0x1A), // 7
            0x002d | 0x005f => Some(0x1B), // -
            0x0038 | 0x002a => Some(0x1C), // 8
            0x0030 | 0x0029 => Some(0x1D), // 0
            0x005d | 0x007d => Some(0x1E), // ]
            0x006f | 0x004f => Some(0x1F), // o/O
            0x0075 | 0x0055 => Some(0x20), // u/U
            0x005b | 0x007b => Some(0x21), // [
            0x0069 | 0x0049 => Some(0x22), // i/I
            0x0070 | 0x0050 => Some(0x23), // p/P
            0xff0d | 0xff8d => Some(0x24), // Return
            0x006c | 0x004c => Some(0x25), // l/L
            0x006a | 0x004a => Some(0x26), // j/J
            0x0027 | 0x0022 => Some(0x27), // '
            0x006b | 0x004b => Some(0x28), // k/K
            0x003b | 0x003a => Some(0x29), // ;
            0x005c | 0x007c => Some(0x2A), // \
            0x002c | 0x003c => Some(0x2B), // ,
            0x002f | 0x003f => Some(0x2C), // /
            0x006e | 0x004e => Some(0x2D), // n/N
            0x006d | 0x004d => Some(0x2E), // m/M
            0x002e | 0x003e => Some(0x2F), // .
            0xff09 => Some(0x30),          // Tab
            0x0020 => Some(0x31),          // Space
            0x0060 | 0x007e => Some(0x32), // `
            0xff08 => Some(0x33),          // BackSpace
            0xff1b => Some(0x35),          // Escape
            0xffeb | 0xffec => Some(0x37), // Command
            0xffe1 | 0xffe2 => Some(0x38), // Shift
            0xffe5 => Some(0x39),          // CapsLock
            0xffe9 | 0xffea => Some(0x3A), // Option/Alt
            0xffe3 | 0xffe4 => Some(0x3B), // Control
            0xffff => Some(0x75),          // ForwardDelete
            0xff50 => Some(0x73),          // Home
            0xff57 => Some(0x77),          // End
            0xff55 => Some(0x74),          // PageUp
            0xff56 => Some(0x79),          // PageDown
            0xff51 => Some(0x7B),          // Left
            0xff53 => Some(0x7C),          // Right
            0xff54 => Some(0x7D),          // Down
            0xff52 => Some(0x7E),          // Up
            _ => None,
        }
    }

    impl ScreenBackend for MacOsBackend {
        fn capture(&self) -> Result<Frame, String> {
            unsafe {
                let display = CGMainDisplayID();
                let image = CGDisplayCreateImage(display);
                if image.is_null() {
                    return Err(crate::i18n::t("macos_screen_recording_denied").into());
                }
                let width = CGImageGetWidth(image);
                let height = CGImageGetHeight(image);
                let bytes_per_row = CGImageGetBytesPerRow(image);
                let provider = CGImageGetDataProvider(image);
                let data = if provider.is_null() {
                    std::ptr::null_mut()
                } else {
                    CGDataProviderCopyData(provider)
                };
                if data.is_null() || width == 0 || height == 0 {
                    if !data.is_null() {
                        CFRelease(data);
                    }
                    CFRelease(image);
                    return Err(crate::i18n::t("macos_pixel_read_err").into());
                }

                let ptr = CFDataGetBytePtr(data);
                let len = CFDataGetLength(data) as usize;
                let row_bytes = width * 4;
                let mut bgra = vec![0u8; row_bytes * height];
                if !ptr.is_null() && bytes_per_row >= row_bytes && len >= bytes_per_row * height {
                    let src = std::slice::from_raw_parts(ptr, len);
                    for r in 0..height {
                        let s = &src[r * bytes_per_row..r * bytes_per_row + row_bytes];
                        let d = &mut bgra[r * row_bytes..(r + 1) * row_bytes];
                        d.copy_from_slice(s);
                    }
                }
                CFRelease(data);
                CFRelease(image);
                Ok(Frame {
                    width: width.min(u16::MAX as usize) as u16,
                    height: height.min(u16::MAX as usize) as u16,
                    bgra,
                })
            }
        }

        fn pointer_event(&self, mask: u8, x: u16, y: u16, width: u16, height: u16) {
            let prev = self.prev_mask.swap(mask & 0x07, Ordering::Relaxed);
            let cur = mask & 0x07;
            // CGDisplayCreateImage returns physical Retina pixels, while CGEvent expects logical points.
            let (lw, lh) = unsafe {
                let d = CGMainDisplayID();
                (CGDisplayPixelsWide(d) as f64, CGDisplayPixelsHigh(d) as f64)
            };
            let pt = CGPoint {
                x: if width > 0 && lw > 0.0 {
                    (x as f64) * lw / (width as f64)
                } else {
                    x as f64
                },
                y: if height > 0 && lh > 0.0 {
                    (y as f64) * lh / (height as f64)
                } else {
                    y as f64
                },
            };
            unsafe {
                let post_mouse = |ty: u32, btn: u32| {
                    let ev = CGEventCreateMouseEvent(std::ptr::null_mut(), ty, pt, btn);
                    if !ev.is_null() {
                        CGEventPost(K_CG_HID_EVENT_TAP, ev);
                        CFRelease(ev);
                    }
                };

                if (cur & 1) != (prev & 1) {
                    post_mouse(
                        if cur & 1 != 0 {
                            K_CG_EVENT_LEFT_MOUSE_DOWN
                        } else {
                            K_CG_EVENT_LEFT_MOUSE_UP
                        },
                        K_CG_MOUSE_BUTTON_LEFT,
                    );
                } else if (cur & 4) != (prev & 4) {
                    post_mouse(
                        if cur & 4 != 0 {
                            K_CG_EVENT_RIGHT_MOUSE_DOWN
                        } else {
                            K_CG_EVENT_RIGHT_MOUSE_UP
                        },
                        K_CG_MOUSE_BUTTON_RIGHT,
                    );
                } else if (cur & 2) != (prev & 2) {
                    post_mouse(
                        if cur & 2 != 0 {
                            K_CG_EVENT_OTHER_MOUSE_DOWN
                        } else {
                            K_CG_EVENT_OTHER_MOUSE_UP
                        },
                        K_CG_MOUSE_BUTTON_CENTER,
                    );
                } else {
                    let move_ty = if cur & 1 != 0 {
                        K_CG_EVENT_LEFT_MOUSE_DRAGGED
                    } else if cur & 4 != 0 {
                        K_CG_EVENT_RIGHT_MOUSE_DRAGGED
                    } else {
                        K_CG_EVENT_MOUSE_MOVED
                    };
                    post_mouse(move_ty, K_CG_MOUSE_BUTTON_LEFT);
                }

                if mask & 0x08 != 0 {
                    let ev = CGEventCreateScrollWheelEvent(
                        std::ptr::null_mut(),
                        K_CG_SCROLL_EVENT_UNIT_LINE,
                        1,
                        3,
                    );
                    if !ev.is_null() {
                        CGEventPost(K_CG_HID_EVENT_TAP, ev);
                        CFRelease(ev);
                    }
                } else if mask & 0x10 != 0 {
                    let ev = CGEventCreateScrollWheelEvent(
                        std::ptr::null_mut(),
                        K_CG_SCROLL_EVENT_UNIT_LINE,
                        1,
                        -3,
                    );
                    if !ev.is_null() {
                        CGEventPost(K_CG_HID_EVENT_TAP, ev);
                        CFRelease(ev);
                    }
                }
            }
        }

        fn key_event(&self, down: bool, keysym: u32) {
            if let Some(kc) = keysym_to_mac_keycode(keysym) {
                unsafe {
                    let ev = CGEventCreateKeyboardEvent(std::ptr::null_mut(), kc, down);
                    if !ev.is_null() {
                        CGEventPost(K_CG_HID_EVENT_TAP, ev);
                        CFRelease(ev);
                    }
                }
            }
        }
    }
}

#[cfg(target_os = "linux")]
mod linux_platform {
    use super::{Frame, ScreenBackend};
    use crate::i18n;
    use std::{
        collections::HashMap,
        sync::{
            atomic::{AtomicU8, Ordering},
            Mutex,
        },
    };
    use x11rb::{
        connection::Connection,
        protocol::{
            xproto::{
                ConnectionExt as _, ImageFormat, BUTTON_PRESS_EVENT, BUTTON_RELEASE_EVENT,
                KEY_PRESS_EVENT, KEY_RELEASE_EVENT, MOTION_NOTIFY_EVENT,
            },
            xtest::ConnectionExt as _,
        },
        rust_connection::RustConnection,
    };

    pub struct LinuxX11Backend {
        conn: Mutex<RustConnection>,
        root: u32,
        prev_mask: AtomicU8,
        keymap: HashMap<u32, u8>,
    }

    impl LinuxX11Backend {
        pub fn new() -> Result<Self, String> {
            let (conn, screen_num) = x11rb::connect(None)
                .map_err(|e| i18n::tf("linux_x11_connect_err", &[("e", &e.to_string())]))?;
            let setup = conn.setup();
            let root = setup.roots[screen_num].root;
            let min_kc = setup.min_keycode;
            let max_kc = setup.max_keycode;
            let count = max_kc.saturating_sub(min_kc).saturating_add(1);
            let mut keymap = HashMap::new();
            if let Ok(cookie) = conn.get_keyboard_mapping(min_kc, count) {
                if let Ok(reply) = cookie.reply() {
                    let per = reply.keysyms_per_keycode as usize;
                    if per > 0 {
                        for (idx, chunk) in reply.keysyms.chunks(per).enumerate() {
                            let kc = min_kc.saturating_add(idx as u8);
                            for &sym in chunk {
                                if sym != 0 {
                                    keymap.entry(sym).or_insert(kc);
                                }
                            }
                        }
                    }
                }
            }
            Ok(Self {
                conn: Mutex::new(conn),
                root,
                prev_mask: AtomicU8::new(0),
                keymap,
            })
        }
    }

    impl ScreenBackend for LinuxX11Backend {
        fn capture(&self) -> Result<Frame, String> {
            let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
            let geom = conn
                .get_geometry(self.root)
                .map_err(|e| i18n::tf("linux_x11_capture_err", &[("e", &e.to_string())]))?
                .reply()
                .map_err(|e| i18n::tf("linux_x11_capture_err", &[("e", &e.to_string())]))?;
            let w = geom.width;
            let h = geom.height;
            let img = conn
                .get_image(ImageFormat::Z_PIXMAP, self.root, 0, 0, w, h, u32::MAX)
                .map_err(|e| i18n::tf("linux_x11_capture_err", &[("e", &e.to_string())]))?
                .reply()
                .map_err(|e| i18n::tf("linux_x11_capture_err", &[("e", &e.to_string())]))?;

            let expected = w as usize * h as usize * 4;
            let mut bgra = if img.data.len() == expected {
                img.data
            } else {
                let mut out = vec![0u8; expected];
                let copy_len = img.data.len().min(expected);
                out[..copy_len].copy_from_slice(&img.data[..copy_len]);
                out
            };
            // Ensure alpha byte is 255
            for px in bgra.chunks_exact_mut(4) {
                px[3] = 255;
            }
            Ok(Frame {
                width: w,
                height: h,
                bgra,
            })
        }

        fn pointer_event(&self, mask: u8, x: u16, y: u16, _width: u16, _height: u16) {
            let prev = self.prev_mask.swap(mask & 0x07, Ordering::Relaxed);
            let cur = mask & 0x07;
            let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
            let _ = conn.xtest_fake_input(
                MOTION_NOTIFY_EVENT,
                0,
                0,
                self.root,
                x as i16,
                y as i16,
                0,
            );
            for (bit, btn) in [(1u8, 1u8), (2u8, 2u8), (4u8, 3u8)] {
                if (cur & bit) != (prev & bit) {
                    let ev_type = if cur & bit != 0 {
                        BUTTON_PRESS_EVENT
                    } else {
                        BUTTON_RELEASE_EVENT
                    };
                    let _ = conn.xtest_fake_input(ev_type, btn, 0, self.root, 0, 0, 0);
                }
            }
            if mask & 0x08 != 0 {
                let _ = conn.xtest_fake_input(BUTTON_PRESS_EVENT, 4, 0, self.root, 0, 0, 0);
                let _ = conn.xtest_fake_input(BUTTON_RELEASE_EVENT, 4, 0, self.root, 0, 0, 0);
            } else if mask & 0x10 != 0 {
                let _ = conn.xtest_fake_input(BUTTON_PRESS_EVENT, 5, 0, self.root, 0, 0, 0);
                let _ = conn.xtest_fake_input(BUTTON_RELEASE_EVENT, 5, 0, self.root, 0, 0, 0);
            }
            let _ = conn.flush();
        }

        fn key_event(&self, down: bool, keysym: u32) {
            if let Some(&kc) = self.keymap.get(&keysym) {
                let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
                let ev_type = if down {
                    KEY_PRESS_EVENT
                } else {
                    KEY_RELEASE_EVENT
                };
                let _ = conn.xtest_fake_input(ev_type, kc, 0, self.root, 0, 0, 0);
                let _ = conn.flush();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    struct MockBackend {
        counter: AtomicU32,
    }

    impl ScreenBackend for MockBackend {
        fn capture(&self) -> Result<Frame, String> {
            let n = self.counter.fetch_add(1, Ordering::Relaxed);
            let w: u16 = 64;
            let h: u16 = 64;
            let mut bgra = vec![0u8; w as usize * h as usize * 4];
            let val = ((n * 17) & 0xFF) as u8;
            for px in bgra.chunks_exact_mut(4) {
                px[0] = val;
                px[1] = val.wrapping_add(40);
                px[2] = val.wrapping_add(80);
                px[3] = 255;
            }
            Ok(Frame {
                width: w,
                height: h,
                bgra,
            })
        }
        fn pointer_event(&self, _mask: u8, _x: u16, _y: u16, _width: u16, _height: u16) {}
        fn key_event(&self, _down: bool, _keysym: u32) {}
    }

    #[tokio::test]
    async fn streams_openh264_hello_and_keyframe() {
        let (mut client, server) = tokio::io::duplex(256 * 1024);
        let (stop_tx, mut stop_rx) = watch::channel(false);
        let backend = Arc::new(MockBackend {
            counter: AtomicU32::new(0),
        });
        let srv = tokio::spawn(async move {
            let _ = serve_connection(
                server,
                Zeroizing::new("test1234".into()),
                backend,
                &mut stop_rx,
            )
            .await;
        });

        stream_proto::client_handshake(&mut client, "test1234")
            .await
            .unwrap();
        let (t1, p1) = stream_proto::read_frame(&mut client).await.unwrap();
        assert_eq!(t1, MSG_SERVER_HELLO);
        let hello: ServerHello = serde_json::from_slice(&p1).unwrap();
        assert_eq!(hello.width, 64);
        assert_eq!(hello.height, 64);
        assert_eq!(hello.codec, "h264");

        let (t2, p2) = stream_proto::read_frame(&mut client).await.unwrap();
        assert_eq!(t2, MSG_VIDEO_FRAME);
        assert_eq!(p2[0] & stream_proto::FLAG_KEYFRAME, stream_proto::FLAG_KEYFRAME);
        assert!(p2.len() > 17);
        // Annex-B start code 00 00 00 01 or 00 00 01
        let nal = &p2[13..];
        assert!(
            nal.starts_with(&[0, 0, 0, 1]) || nal.starts_with(&[0, 0, 1]),
            "expected Annex-B start code"
        );

        let _ = stop_tx.send(true);
        let _ = srv.await;
    }
}
