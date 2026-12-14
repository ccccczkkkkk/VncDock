use crate::{i18n, vnc};
use serde::{Deserialize, Serialize};
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};

pub const MAGIC: &[u8; 4] = b"VDS1";

pub const MSG_SERVER_HELLO: u8 = 0x01;
pub const MSG_VIDEO_FRAME: u8 = 0x02;
pub const MSG_ERROR: u8 = 0x03;

pub const MSG_POINTER_EVENT: u8 = 0x10;
pub const MSG_KEY_EVENT: u8 = 0x11;
pub const MSG_REQUEST_KEYFRAME: u8 = 0x12;
pub const MSG_SET_STREAM_CONFIG: u8 = 0x13;

pub const FLAG_KEYFRAME: u8 = 0x01;

const MAX_FRAME_LEN: usize = 16 * 1024 * 1024;
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(8);

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ServerHello {
    pub width: u16,
    pub height: u16,
    pub fps: u8,
    pub codec: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamConfigUpdate {
    pub fps: Option<u8>,
    pub bitrate_kbps: Option<u32>,
}

pub async fn write_frame<W: AsyncWrite + Unpin>(
    w: &mut W,
    msg_type: u8,
    payload: &[u8],
) -> Result<(), String> {
    if payload.len() > MAX_FRAME_LEN {
        return Err("stream frame exceeds max size".into());
    }
    let mut header = [0u8; 5];
    header[0] = msg_type;
    header[1..5].copy_from_slice(&(payload.len() as u32).to_be_bytes());
    w.write_all(&header).await.map_err(|e| e.to_string())?;
    if !payload.is_empty() {
        w.write_all(payload).await.map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub async fn read_frame<R: AsyncRead + Unpin>(r: &mut R) -> Result<(u8, Vec<u8>), String> {
    let mut header = [0u8; 5];
    r.read_exact(&mut header).await.map_err(|e| e.to_string())?;
    let msg_type = header[0];
    let len = u32::from_be_bytes([header[1], header[2], header[3], header[4]]) as usize;
    if len > MAX_FRAME_LEN {
        return Err("incoming stream frame exceeds max size".into());
    }
    let mut payload = vec![0u8; len];
    if len > 0 {
        r.read_exact(&mut payload).await.map_err(|e| e.to_string())?;
    }
    Ok((msg_type, payload))
}

pub async fn server_handshake<S: AsyncRead + AsyncWrite + Unpin>(
    stream: &mut S,
    secret: &str,
) -> Result<(), String> {
    let challenge = *uuid::Uuid::new_v4().as_bytes();
    let expected = vnc::encrypt_vnc_challenge(secret, &challenge)?;

    let mut greeting = [0u8; 20];
    greeting[0..4].copy_from_slice(MAGIC);
    greeting[4..20].copy_from_slice(&challenge);
    tokio::time::timeout(HANDSHAKE_TIMEOUT, stream.write_all(&greeting))
        .await
        .map_err(|_| "handshake timeout".to_string())?
        .map_err(|e| e.to_string())?;

    let mut response = [0u8; 16];
    tokio::time::timeout(HANDSHAKE_TIMEOUT, stream.read_exact(&mut response))
        .await
        .map_err(|_| "auth response timeout".to_string())?
        .map_err(|e| e.to_string())?;

    if response == expected {
        tokio::time::timeout(HANDSHAKE_TIMEOUT, stream.write_all(&[0u8]))
            .await
            .map_err(|_| "auth ack timeout".to_string())?
            .map_err(|e| e.to_string())?;
        Ok(())
    } else {
        let _ = stream.write_all(&[1u8]).await;
        Err("authentication failed".into())
    }
}

pub async fn client_handshake<S: AsyncRead + AsyncWrite + Unpin>(
    stream: &mut S,
    secret: &str,
) -> Result<(), String> {
    let mut greeting = [0u8; 20];
    tokio::time::timeout(HANDSHAKE_TIMEOUT, stream.read_exact(&mut greeting))
        .await
        .map_err(|_| i18n::t("vnc_handshake_timeout").to_string())?
        .map_err(|e| i18n::tf("vnc_handshake_err", &[("e", &e.to_string())]))?;

    if &greeting[0..4] != MAGIC {
        return Err(i18n::tr(
            "目标端口不是 VncDock 原生 H.264 服务端",
            "Target port is not a VncDock native H.264 stream server",
            "対象ポートは VncDock ネイティブ H.264 サーバーではありません",
            "대상 포트가 VncDock 기본 H.264 스트림 서버가 아닙니다",
        )
        .into());
    }
    let mut challenge = [0u8; 16];
    challenge.copy_from_slice(&greeting[4..20]);
    let response = vnc::encrypt_vnc_challenge(secret, &challenge)?;

    tokio::time::timeout(HANDSHAKE_TIMEOUT, stream.write_all(&response))
        .await
        .map_err(|_| i18n::t("vnc_auth_timeout").to_string())?
        .map_err(|e| i18n::tf("vnc_handshake_err", &[("e", &e.to_string())]))?;

    let mut status = [0u8; 1];
    tokio::time::timeout(HANDSHAKE_TIMEOUT, stream.read_exact(&mut status))
        .await
        .map_err(|_| i18n::t("vnc_auth_timeout").to_string())?
        .map_err(|e| i18n::tf("vnc_handshake_err", &[("e", &e.to_string())]))?;

    if status[0] != 0 {
        return Err(i18n::t("vnc_wrong_password").into());
    }
    Ok(())
}

pub fn encode_video_frame(
    keyframe: bool,
    ts_us: u64,
    width: u16,
    height: u16,
    annexb: &[u8],
) -> Vec<u8> {
    let mut out = Vec::with_capacity(13 + annexb.len());
    out.push(if keyframe { FLAG_KEYFRAME } else { 0 });
    out.extend_from_slice(&ts_us.to_be_bytes());
    out.extend_from_slice(&width.to_be_bytes());
    out.extend_from_slice(&height.to_be_bytes());
    out.extend_from_slice(annexb);
    out
}

pub fn decode_pointer_event(payload: &[u8]) -> Option<(u8, u16, u16, i16)> {
    if payload.len() < 7 {
        return None;
    }
    let mask = payload[0];
    let x = u16::from_be_bytes([payload[1], payload[2]]);
    let y = u16::from_be_bytes([payload[3], payload[4]]);
    let wheel = i16::from_be_bytes([payload[5], payload[6]]);
    Some((mask, x, y, wheel))
}

pub fn decode_key_event(payload: &[u8]) -> Option<(bool, u32)> {
    if payload.len() < 5 {
        return None;
    }
    let down = payload[0] != 0;
    let keysym = u32::from_be_bytes([payload[1], payload[2], payload[3], payload[4]]);
    Some((down, keysym))
}

/// Converts top-down 32-bit BGRA pixels into planar YUV420p (even dimensions).
/// Returns `(even_width, even_height)`.
pub fn bgra_to_yuv420p(
    bgra: &[u8],
    width: usize,
    height: usize,
    yuv_out: &mut Vec<u8>,
) -> (usize, usize) {
    let ew = width & !1;
    let eh = height & !1;
    let y_len = ew * eh;
    let uv_len = (ew / 2) * (eh / 2);
    yuv_out.resize(y_len + uv_len * 2, 0);
    if ew == 0 || eh == 0 || bgra.len() < width * height * 4 {
        return (0, 0);
    }

    let (y_plane, uv_planes) = yuv_out.split_at_mut(y_len);
    let (u_plane, v_plane) = uv_planes.split_at_mut(uv_len);
    let stride = width * 4;
    let half_w = ew / 2;

    for row in (0..eh).step_by(2) {
        let row0 = &bgra[row * stride..row * stride + ew * 4];
        let row1 = &bgra[(row + 1) * stride..(row + 1) * stride + ew * 4];
        let (y0_row, y1_row) = y_plane[row * ew..(row + 2) * ew].split_at_mut(ew);
        let uv_row = (row / 2) * half_w;

        for col in (0..ew).step_by(2) {
            let i0 = col * 4;
            let i1 = i0 + 4;

            let (b00, g00, r00) = (row0[i0] as i32, row0[i0 + 1] as i32, row0[i0 + 2] as i32);
            let (b01, g01, r01) = (row0[i1] as i32, row0[i1 + 1] as i32, row0[i1 + 2] as i32);
            let (b10, g10, r10) = (row1[i0] as i32, row1[i0 + 1] as i32, row1[i0 + 2] as i32);
            let (b11, g11, r11) = (row1[i1] as i32, row1[i1 + 1] as i32, row1[i1 + 2] as i32);

            y0_row[col] = (((66 * r00 + 129 * g00 + 25 * b00 + 128) >> 8) + 16).clamp(0, 255) as u8;
            y0_row[col + 1] =
                (((66 * r01 + 129 * g01 + 25 * b01 + 128) >> 8) + 16).clamp(0, 255) as u8;
            y1_row[col] = (((66 * r10 + 129 * g10 + 25 * b10 + 128) >> 8) + 16).clamp(0, 255) as u8;
            y1_row[col + 1] =
                (((66 * r11 + 129 * g11 + 25 * b11 + 128) >> 8) + 16).clamp(0, 255) as u8;

            let r = (r00 + r01 + r10 + r11 + 2) >> 2;
            let g = (g00 + g01 + g10 + g11 + 2) >> 2;
            let b = (b00 + b01 + b10 + b11 + 2) >> 2;

            let uv_idx = uv_row + (col / 2);
            u_plane[uv_idx] =
                (((-38 * r - 74 * g + 112 * b + 128) >> 8) + 128).clamp(0, 255) as u8;
            v_plane[uv_idx] =
                (((112 * r - 94 * g - 18 * b + 128) >> 8) + 128).clamp(0, 255) as u8;
        }
    }

    (ew, eh)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn handshake_accepts_good_and_rejects_bad_password() {
        for (attempt, ok) in [("desk1234", true), ("wrongpw", false)] {
            let (mut client, mut server) = tokio::io::duplex(256);
            let srv = tokio::spawn(async move { server_handshake(&mut server, "desk1234").await });
            let cli = client_handshake(&mut client, attempt).await;
            let srv_res = srv.await.unwrap();
            assert_eq!(cli.is_ok(), ok);
            assert_eq!(srv_res.is_ok(), ok);
        }
    }

    #[tokio::test]
    async fn frame_roundtrip_and_decoders() {
        let (mut a, mut b) = tokio::io::duplex(1024);
        let payload = encode_video_frame(true, 123_456, 1920, 1080, &[0, 0, 0, 1, 0x67]);
        write_frame(&mut a, MSG_VIDEO_FRAME, &payload).await.unwrap();
        let (ty, got) = read_frame(&mut b).await.unwrap();
        assert_eq!(ty, MSG_VIDEO_FRAME);
        assert_eq!(got, payload);
        assert_eq!(got[0], FLAG_KEYFRAME);
        assert_eq!(u64::from_be_bytes(got[1..9].try_into().unwrap()), 123_456);
        assert_eq!(u16::from_be_bytes([got[9], got[10]]), 1920);
        assert_eq!(u16::from_be_bytes([got[11], got[12]]), 1080);

        let ptr = [0x01u8, 0x01, 0x00, 0x00, 0x80, 0xFF, 0x88]; // mask=1, x=256, y=128, wheel=-120
        assert_eq!(decode_pointer_event(&ptr), Some((1, 256, 128, -120)));
        let key = [1u8, 0x00, 0x00, 0xFF, 0x0D]; // down=true, Return
        assert_eq!(decode_key_event(&key), Some((true, 0xFF0D)));
    }

    #[test]
    fn bgra_to_yuv420p_produces_valid_planes() {
        // 4x2 solid white BGRA
        let bgra = vec![255u8; 4 * 2 * 4];
        let mut yuv = Vec::new();
        let (ew, eh) = bgra_to_yuv420p(&bgra, 4, 2, &mut yuv);
        assert_eq!((ew, eh), (4, 2));
        assert_eq!(yuv.len(), 4 * 2 + 2 + 2);
        // White in BT.601 limited range: Y ~ 235, U ~ 128, V ~ 128
        for &y in &yuv[0..8] {
            assert!((230..=240).contains(&y), "unexpected Y={y}");
        }
        for &uv in &yuv[8..12] {
            assert!((126..=130).contains(&uv), "unexpected UV={uv}");
        }
    }
}
