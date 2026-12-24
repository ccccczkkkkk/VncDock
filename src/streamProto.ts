export const MSG_SERVER_HELLO = 0x01;
export const MSG_VIDEO_FRAME = 0x02;
export const MSG_ERROR = 0x03;

export const MSG_POINTER_EVENT = 0x10;
export const MSG_KEY_EVENT = 0x11;
export const MSG_REQUEST_KEYFRAME = 0x12;
export const MSG_SET_STREAM_CONFIG = 0x13;
export const MSG_CLIPBOARD_TEXT = 0x14;

export type ServerHello = {
  width: number;
  height: number;
  fps: number;
  codec: string;
};

export type DecodedServerMessage =
  | { type: "hello"; hello: ServerHello }
  | {
      type: "frame";
      keyframe: boolean;
      timestampUs: number;
      width: number;
      height: number;
      data: Uint8Array;
    }
  | { type: "error"; message: string }
  | { type: "clipboard"; text: string };

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

export function decodeServerMessage(
  buf: ArrayBuffer,
): DecodedServerMessage | null {
  if (buf.byteLength < 1) return null;
  const view = new DataView(buf);
  const msgType = view.getUint8(0);

  if (msgType === MSG_SERVER_HELLO) {
    try {
      const json = textDecoder.decode(new Uint8Array(buf, 1));
      const hello = JSON.parse(json) as ServerHello;
      return { type: "hello", hello };
    } catch {
      return null;
    }
  }

  if (msgType === MSG_VIDEO_FRAME) {
    if (buf.byteLength < 14) return null;
    const flags = view.getUint8(1);
    const keyframe = (flags & 0x01) !== 0;
    const tsBig = view.getBigUint64(2, false);
    const timestampUs = Number(tsBig);
    const width = view.getUint16(10, false);
    const height = view.getUint16(12, false);
    const data = new Uint8Array(buf, 14);
    return { type: "frame", keyframe, timestampUs, width, height, data };
  }

  if (msgType === MSG_ERROR) {
    const message = textDecoder.decode(new Uint8Array(buf, 1));
    return { type: "error", message };
  }

  if (msgType === MSG_CLIPBOARD_TEXT) {
    const text = textDecoder.decode(new Uint8Array(buf, 1));
    return { type: "clipboard", text };
  }

  return null;
}

export function encodePointerEvent(
  mask: number,
  x: number,
  y: number,
  wheel = 0,
): Uint8Array {
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  view.setUint8(0, MSG_POINTER_EVENT);
  view.setUint8(1, mask & 0xff);
  view.setUint16(2, Math.max(0, Math.min(65535, Math.round(x))), false);
  view.setUint16(4, Math.max(0, Math.min(65535, Math.round(y))), false);
  view.setInt16(6, Math.max(-32768, Math.min(32767, Math.round(wheel))), false);
  return new Uint8Array(buf);
}

export function encodeKeyEvent(down: boolean, keysym: number): Uint8Array {
  const buf = new ArrayBuffer(6);
  const view = new DataView(buf);
  view.setUint8(0, MSG_KEY_EVENT);
  view.setUint8(1, down ? 1 : 0);
  view.setUint32(2, keysym >>> 0, false);
  return new Uint8Array(buf);
}

export function encodeRequestKeyframe(): Uint8Array {
  return new Uint8Array([MSG_REQUEST_KEYFRAME]);
}

export function encodeSetStreamConfig(
  fps: number,
  bitrateKbps: number,
): Uint8Array {
  const payload = textEncoder.encode(JSON.stringify({ fps, bitrateKbps }));
  const out = new Uint8Array(1 + payload.byteLength);
  out[0] = MSG_SET_STREAM_CONFIG;
  out.set(payload, 1);
  return out;
}

export function encodeClipboardText(text: string): Uint8Array {
  const payload = textEncoder.encode(text);
  const out = new Uint8Array(1 + payload.byteLength);
  out[0] = MSG_CLIPBOARD_TEXT;
  out.set(payload, 1);
  return out;
}

/**
 * Extract WebCodecs AVC codec string (e.g. "avc1.42001f") from an Annex-B H.264
 * bitstream by locating the first SPS (NAL unit type 7).
 */
export function parseAvcCodecFromAnnexB(data: Uint8Array): string | null {
  const n = data.length;
  let i = 0;
  while (i + 4 < n) {
    let startLen = 0;
    if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 1) {
      startLen = 3;
    } else if (
      i + 5 < n &&
      data[i] === 0 &&
      data[i + 1] === 0 &&
      data[i + 2] === 0 &&
      data[i + 3] === 1
    ) {
      startLen = 4;
    }
    if (startLen > 0) {
      const nalStart = i + startLen;
      if (nalStart + 3 < n) {
        const nalType = data[nalStart] & 0x1f;
        if (nalType === 7) {
          const hex = (b: number) => b.toString(16).padStart(2, "0");
          return `avc1.${hex(data[nalStart + 1])}${hex(data[nalStart + 2])}${hex(data[nalStart + 3])}`;
        }
      }
      i = nalStart;
    } else {
      i++;
    }
  }
  return null;
}

const SPECIAL_KEYSYMS: Record<string, number> = {
  Backspace: 0xff08,
  Tab: 0xff09,
  Enter: 0xff0d,
  Pause: 0xff13,
  ScrollLock: 0xff14,
  Escape: 0xff1b,
  Delete: 0xffff,
  Home: 0xff50,
  ArrowLeft: 0xff51,
  ArrowUp: 0xff52,
  ArrowRight: 0xff53,
  ArrowDown: 0xff54,
  PageUp: 0xff55,
  PageDown: 0xff56,
  End: 0xff57,
  PrintScreen: 0xff61,
  Insert: 0xff63,
  ContextMenu: 0xff67,
  NumLock: 0xff7f,
  F1: 0xffbe,
  F2: 0xffbf,
  F3: 0xffc0,
  F4: 0xffc1,
  F5: 0xffc2,
  F6: 0xffc3,
  F7: 0xffc4,
  F8: 0xffc5,
  F9: 0xffc6,
  F10: 0xffc7,
  F11: 0xffc8,
  F12: 0xffc9,
  Shift: 0xffe1,
  Control: 0xffe3,
  CapsLock: 0xffe5,
  Meta: 0xffeb,
  Alt: 0xffe9,
};

export function domKeyToX11Keysym(e: {
  key: string;
  code?: string;
}): number | null {
  if (e.key === "Shift") return e.code === "ShiftRight" ? 0xffe2 : 0xffe1;
  if (e.key === "Control") return e.code === "ControlRight" ? 0xffe4 : 0xffe3;
  if (e.key === "Alt") return e.code === "AltRight" ? 0xffea : 0xffe9;
  if (e.key === "Meta") return e.code === "MetaRight" ? 0xffec : 0xffeb;

  const special = SPECIAL_KEYSYMS[e.key];
  if (special !== undefined) return special;

  if (e.key.length === 1) {
    const cp = e.key.codePointAt(0);
    if (cp === undefined) return null;
    if (cp >= 0x20 && cp <= 0x7e) return cp;
    return 0x01000000 | cp;
  }

  // Handle surrogate pairs (single Unicode character outside BMP)
  const chars = Array.from(e.key);
  if (chars.length === 1) {
    const cp = chars[0].codePointAt(0);
    if (cp !== undefined) return 0x01000000 | cp;
  }

  return null;
}

/**
 * Convert DOM MouseEvent.buttons bitmask (1=L, 2=R, 4=M) to protocol/RFB mask
 * (1=L, 2=M, 4=R).
 */
export function domButtonsToProtocolMask(buttons: number): number {
  let mask = 0;
  if (buttons & 1) mask |= 1; // Left
  if (buttons & 4) mask |= 2; // Middle
  if (buttons & 2) mask |= 4; // Right
  return mask;
}
