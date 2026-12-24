use crate::{
    connection, i18n,
    model::Machine,
    stream_proto::{self, ServerHello, MSG_ERROR, MSG_PING, MSG_PONG, MSG_SERVER_HELLO},
};
use russh::Disconnect;
use serde::Serialize;
use std::{sync::Arc, time::Duration};
use tauri::AppHandle;
use tokio::{
    io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::watch,
};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeStreamInfo {
    pub id: String,
    pub machine_name: String,
    pub ws_url: String,
    pub width: u16,
    pub height: u16,
    pub fps: u8,
    pub codec: String,
}

trait AsyncStream: AsyncRead + AsyncWrite + Unpin + Send {}
impl<T: AsyncRead + AsyncWrite + Unpin + Send> AsyncStream for T {}

/// Minimal pure-Rust SHA-1 (used exclusively for RFC 6455 Sec-WebSocket-Accept).
fn sha1(data: &[u8]) -> [u8; 20] {
    let mut h: [u32; 5] = [
        0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0,
    ];
    let bit_len = (data.len() as u64) * 8;
    let mut msg = data.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    let mut w = [0u32; 80];
    for chunk in msg.chunks_exact(64) {
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let (mut a, mut b, mut c, mut d, mut e) = (h[0], h[1], h[2], h[3], h[4]);
        for (i, &wi) in w.iter().enumerate() {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A827999u32),
                20..=39 => (b ^ c ^ d, 0x6ED9EBA1u32),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1BBCDCu32),
                _ => (b ^ c ^ d, 0xCA62C1D6u32),
            };
            let temp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(wi);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
    }

    let mut out = [0u8; 20];
    for (i, val) in h.iter().enumerate() {
        out[i * 4..i * 4 + 4].copy_from_slice(&val.to_be_bytes());
    }
    out
}

fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((triple >> 6) & 0x3F) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(triple & 0x3F) as usize] as char
        } else {
            '='
        });
    }
    out
}

pub fn ws_accept_key(client_key: &str) -> String {
    let mut buf = String::with_capacity(client_key.len() + 36);
    buf.push_str(client_key.trim());
    buf.push_str("258EAFA5-E914-47DA-95CA-C5AB0DC85B11");
    base64_encode(&sha1(buf.as_bytes()))
}

async fn ws_server_handshake<S: AsyncRead + AsyncWrite + Unpin>(stream: &mut S) -> Result<(), String> {
    let mut req = Vec::with_capacity(512);
    let mut tmp = [0u8; 512];
    loop {
        let n = stream.read(&mut tmp).await.map_err(|e| e.to_string())?;
        if n == 0 {
            return Err("WebSocket closed during handshake".into());
        }
        req.extend_from_slice(&tmp[..n]);
        if req.windows(4).any(|w| w == b"\r\n\r\n") {
            break;
        }
        if req.len() > 8192 {
            return Err("WebSocket handshake header too large".into());
        }
    }
    let text = String::from_utf8_lossy(&req);
    let mut key = None;
    for line in text.lines() {
        if let Some((name, val)) = line.split_once(':') {
            if name.trim().eq_ignore_ascii_case("sec-websocket-key") {
                key = Some(val.trim().to_string());
                break;
            }
        }
    }
    let Some(client_key) = key else {
        return Err("Missing Sec-WebSocket-Key".into());
    };
    let accept = ws_accept_key(&client_key);
    let resp = format!(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n"
    );
    stream
        .write_all(resp.as_bytes())
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

async fn write_ws_frame<W: AsyncWrite + Unpin>(
    w: &mut W,
    opcode: u8,
    payload: &[u8],
) -> Result<(), String> {
    let mut header = Vec::with_capacity(10);
    header.push(0x80 | (opcode & 0x0F));
    let len = payload.len();
    if len < 126 {
        header.push(len as u8);
    } else if len <= 65535 {
        header.push(126);
        header.extend_from_slice(&(len as u16).to_be_bytes());
    } else {
        header.push(127);
        header.extend_from_slice(&(len as u64).to_be_bytes());
    }
    w.write_all(&header).await.map_err(|e| e.to_string())?;
    if !payload.is_empty() {
        w.write_all(payload).await.map_err(|e| e.to_string())?;
    }
    w.flush().await.map_err(|e| e.to_string())?;
    Ok(())
}

enum WsIncoming {
    Binary(Vec<u8>),
    Ping(Vec<u8>),
    Close,
}

async fn read_ws_message<R: AsyncRead + Unpin>(reader: &mut R) -> Result<WsIncoming, String> {
    loop {
        let mut h = [0u8; 2];
        reader.read_exact(&mut h).await.map_err(|e| e.to_string())?;
        let opcode = h[0] & 0x0F;
        let masked = (h[1] & 0x80) != 0;
        let mut len = (h[1] & 0x7F) as u64;
        if len == 126 {
            let mut ext = [0u8; 2];
            reader
                .read_exact(&mut ext)
                .await
                .map_err(|e| e.to_string())?;
            len = u16::from_be_bytes(ext) as u64;
        } else if len == 127 {
            let mut ext = [0u8; 8];
            reader
                .read_exact(&mut ext)
                .await
                .map_err(|e| e.to_string())?;
            len = u64::from_be_bytes(ext);
        }
        if len > 1024 * 1024 {
            return Err("WebSocket incoming frame too large".into());
        }
        let mut mask = [0u8; 4];
        if masked {
            reader
                .read_exact(&mut mask)
                .await
                .map_err(|e| e.to_string())?;
        }
        let mut payload = vec![0u8; len as usize];
        if len > 0 {
            reader
                .read_exact(&mut payload)
                .await
                .map_err(|e| e.to_string())?;
        }
        if masked {
            for (i, b) in payload.iter_mut().enumerate() {
                *b ^= mask[i & 3];
            }
        }
        match opcode {
            0x02 => return Ok(WsIncoming::Binary(payload)),
            0x08 => return Ok(WsIncoming::Close),
            0x09 => return Ok(WsIncoming::Ping(payload)),
            0x0A => {} // Pong
            _ => {}
        }
    }
}

#[cfg(test)]
async fn read_ws_binary<S: AsyncRead + AsyncWrite + Unpin>(
    stream: &mut S,
) -> Result<Option<Vec<u8>>, String> {
    loop {
        match read_ws_message(stream).await? {
            WsIncoming::Binary(p) => return Ok(Some(p)),
            WsIncoming::Close => return Ok(None),
            WsIncoming::Ping(p) => {
                let _ = write_ws_frame(stream, 0x0A, &p).await;
            }
        }
    }
}

pub async fn start_native_bridge(
    app: AppHandle,
    m: Machine,
    pin: Option<String>,
    secrets: connection::ConnectSecrets,
    mut stop_rx: watch::Receiver<bool>,
) -> Result<NativeStreamInfo, String> {
    let (mut remote, ssh_handle): (Box<dyn AsyncStream>, Option<Arc<connection::SshHandle>>) =
        if m.mode == "ssh-native" {
            connection::report(
                &app,
                &m.id,
                "authenticating",
                i18n::t("phase_authenticating"),
                None,
            );
            let pin_str = pin
                .as_deref()
                .ok_or_else(|| i18n::t("pin_required").to_string())?;
            let ssh = connection::ssh_login(&m, &secrets.ssh, pin_str).await?;
            if secrets.remember && !secrets.ssh.is_empty() {
                crate::store::save_password(&m.id, "ssh", &secrets.ssh)?;
            }
            connection::report(
                &app,
                &m.id,
                "preparing",
                i18n::t("phase_checking_vnc"),
                None,
            );
            let ch = tokio::time::timeout(
                Duration::from_secs(10),
                ssh.channel_open_direct_tcpip(&m.vnc_host, m.vnc_port as u32, "127.0.0.1", 0),
            )
            .await
            .map_err(|_| i18n::t("vnc_port_timeout").to_string())?
            .map_err(|_| i18n::t("vnc_port_unreachable").to_string())?;
            (Box::new(ch.into_stream()), Some(Arc::new(ssh)))
        } else {
            connection::report(
                &app,
                &m.id,
                "preparing",
                i18n::t("phase_checking_vnc"),
                None,
            );
            let tcp = tokio::time::timeout(
                Duration::from_secs(if m.force_tcp { 20 } else { 8 }),
                TcpStream::connect((m.host.as_str(), m.vnc_port)),
            )
            .await
            .map_err(|_| i18n::t("vnc_direct_timeout").to_string())?
            .map_err(|e| i18n::tf("vnc_direct_err", &[("e", &e.to_string())]))?;
            let _ = tcp.set_nodelay(true);
            (Box::new(tcp), None)
        };

    stream_proto::client_handshake(&mut remote, &secrets.vnc).await?;
    if secrets.remember && !secrets.vnc.is_empty() {
        crate::store::save_password(&m.id, "vnc", &secrets.vnc)?;
    }

    let (msg_type, hello_payload) =
        tokio::time::timeout(Duration::from_secs(8), stream_proto::read_frame(&mut remote))
            .await
            .map_err(|_| i18n::t("vnc_handshake_timeout").to_string())??;
    if msg_type != MSG_SERVER_HELLO {
        return Err("Expected ServerHello from native H.264 host".into());
    }
    let hello: ServerHello =
        serde_json::from_slice(&hello_payload).map_err(|e| format!("Invalid ServerHello: {e}"))?;

    let listener = TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(|e| e.to_string())?;
    let local_port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let ws_url = format!("ws://127.0.0.1:{local_port}");

    let info = NativeStreamInfo {
        id: m.id.clone(),
        machine_name: m.name.clone(),
        ws_url,
        width: hello.width,
        height: hello.height,
        fps: hello.fps,
        codec: hello.codec,
    };

    connection::report(
        &app,
        &m.id,
        "viewer_running",
        i18n::t("stream_connected"),
        Some(local_port),
    );

    let machine_id = m.id.clone();
    tokio::spawn(async move {
        let end = async {
            let accept_res = tokio::select! {
                _ = stop_rx.changed() => return ("idle", i18n::t("session_disconnected").to_string()),
                r = tokio::time::timeout(Duration::from_secs(15), listener.accept()) => r,
            };
            let Ok(Ok((mut ws, _))) = accept_res else {
                return ("error", "WebSocket viewer connection timed out".into());
            };
            let _ = ws.set_nodelay(true);
            if let Err(e) = ws_server_handshake(&mut ws).await {
                return ("error", e);
            }

            // Send initial ServerHello to WebView
            let mut hello_ws = Vec::with_capacity(1 + hello_payload.len());
            hello_ws.push(MSG_SERVER_HELLO);
            hello_ws.extend_from_slice(&hello_payload);
            if let Err(e) = write_ws_frame(&mut ws, 0x02, &hello_ws).await {
                return ("error", e);
            }

            // Split both remote and WebSocket streams so neither reader is ever cancelled mid-frame.
            let (mut remote_r, mut remote_w) = tokio::io::split(remote);
            let (mut ws_r, mut ws_w) = tokio::io::split(ws);
            let (ws_tx, mut ws_rx) = tokio::sync::mpsc::channel::<(u8, Vec<u8>)>(64);
            let (remote_tx, mut remote_rx) = tokio::sync::mpsc::channel::<(u8, Vec<u8>)>(64);

            let mut ws_writer_task = tokio::spawn(async move {
                while let Some((opcode, data)) = ws_rx.recv().await {
                    if let Err(e) = write_ws_frame(&mut ws_w, opcode, &data).await {
                        return Err(format!("ws write: {e}"));
                    }
                }
                Ok::<(), String>(())
            });

            let mut remote_writer_task = tokio::spawn(async move {
                let mut heartbeat = tokio::time::interval(Duration::from_secs(10));
                heartbeat.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
                loop {
                    tokio::select! {
                        _ = heartbeat.tick() => {
                            if let Err(e) = stream_proto::write_frame(&mut remote_w, MSG_PING, &[]).await {
                                return Err(format!("remote ping: {e}"));
                            }
                        }
                        item = remote_rx.recv() => {
                            let Some((ty, data)) = item else { break };
                            if let Err(e) = stream_proto::write_frame(&mut remote_w, ty, &data).await {
                                return Err(format!("remote write: {e}"));
                            }
                        }
                    }
                }
                Ok::<(), String>(())
            });

            let ws_tx_remote = ws_tx.clone();
            let mut remote_to_ws_task = tokio::spawn(async move {
                loop {
                    match stream_proto::read_frame(&mut remote_r).await {
                        Ok((MSG_PONG, _)) => continue,
                        Ok((ty, payload)) => {
                            let mut ws_buf = Vec::with_capacity(1 + payload.len());
                            ws_buf.push(ty);
                            ws_buf.extend_from_slice(&payload);
                            if ws_tx_remote.send((0x02, ws_buf)).await.is_err() {
                                break;
                            }
                        }
                        Err(e) => {
                            let mut err_buf = Vec::with_capacity(1 + e.len());
                            err_buf.push(MSG_ERROR);
                            err_buf.extend_from_slice(e.as_bytes());
                            let _ = ws_tx_remote.send((0x02, err_buf)).await;
                            return Err(format!("remote read: {e}"));
                        }
                    }
                }
                Ok::<(), String>(())
            });

            let ws_tx_pong = ws_tx;
            let mut ws_to_remote_task = tokio::spawn(async move {
                loop {
                    match read_ws_message(&mut ws_r).await {
                        Ok(WsIncoming::Binary(msg)) => {
                            if !msg.is_empty()
                                && remote_tx.send((msg[0], msg[1..].to_vec())).await.is_err()
                            {
                                break;
                            }
                        }
                        Ok(WsIncoming::Ping(p)) => {
                            if ws_tx_pong.send((0x0A, p)).await.is_err() {
                                break;
                            }
                        }
                        Ok(WsIncoming::Close) => break,
                        Err(e) => return Err(format!("ws read: {e}")),
                    }
                }
                Ok::<(), String>(())
            });

            let reason = tokio::select! {
                _ = async {
                    loop {
                        if stop_rx.changed().await.is_err() || *stop_rx.borrow() {
                            break;
                        }
                    }
                } => ("idle", i18n::t("session_disconnected").to_string()),
                r = &mut remote_to_ws_task => match r {
                    Ok(Err(e)) => ("error", format!("{} ({e})", i18n::t("session_disconnected"))),
                    _ => ("idle", i18n::t("session_disconnected").to_string()),
                },
                r = &mut remote_writer_task => match r {
                    Ok(Err(e)) => ("error", format!("{} ({e})", i18n::t("session_disconnected"))),
                    _ => ("idle", i18n::t("session_disconnected").to_string()),
                },
                r = &mut ws_to_remote_task => match r {
                    Ok(Err(e)) => ("idle", format!("{} ({e})", i18n::t("viewer_closed"))),
                    _ => ("idle", i18n::t("viewer_closed").to_string()),
                },
                _ = &mut ws_writer_task => ("idle", i18n::t("viewer_closed").to_string()),
            };
            remote_to_ws_task.abort();
            remote_writer_task.abort();
            ws_to_remote_task.abort();
            ws_writer_task.abort();
            reason
        }
        .await;

        if let Some(ssh) = ssh_handle {
            let _ = ssh
                .disconnect(Disconnect::ByApplication, "Disconnected", "en")
                .await;
        }
        connection::report(&app, &machine_id, end.0, &end.1, None);
    });

    Ok(info)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rfc6455_accept_key_matches_spec() {
        // RFC 6455 Section 1.3 test vector
        assert_eq!(
            ws_accept_key("dGhlIHNhbXBsZSBub25jZQ=="),
            "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="
        );
    }

    #[tokio::test]
    async fn ws_binary_frame_roundtrip() {
        let (mut a, mut b) = tokio::io::duplex(4096);
        let payload = vec![0x02u8, 0x01, 0x00, 0x00, 0x00, 0x01, 0x67];
        write_ws_frame(&mut a, 0x02, &payload).await.unwrap();
        let got = read_ws_binary(&mut b).await.unwrap().unwrap();
        assert_eq!(got, payload);

        // Close frame returns None
        write_ws_frame(&mut a, 0x08, &[]).await.unwrap();
        assert!(read_ws_binary(&mut b).await.unwrap().is_none());
    }
}
