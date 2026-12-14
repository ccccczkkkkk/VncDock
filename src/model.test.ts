import { describe, expect, it } from "vitest";
import {
  SUPPORTED_LANGS,
  dictionaries,
  resolveLang,
  translate,
} from "./i18n";
import {
  buildHostShareSnippet,
  defaultDisplayOptions,
  defaultHostConfig,
  filterMachines,
  isNativeMode,
  isSshMode,
  newMachine,
  normalizeDisplayOptions,
  parseMachineSnippet,
  parseMissingVncTool,
  validateMachine,
} from "./model";
import {
  MSG_ERROR,
  MSG_KEY_EVENT,
  MSG_POINTER_EVENT,
  MSG_REQUEST_KEYFRAME,
  MSG_SERVER_HELLO,
  MSG_VIDEO_FRAME,
  decodeServerMessage,
  domButtonsToProtocolMask,
  domKeyToX11Keysym,
  encodeKeyEvent,
  encodePointerEvent,
  encodeRequestKeyframe,
  parseAvcCodecFromAnnexB,
} from "./streamProto";

const sampleMachine = () => ({
  ...newMachine(),
  id: "lab-workstation",
  name: "Lab Workstation",
  group: "实验室",
  host: "192.168.10.24",
  username: "ubuntu",
  autoStart: true,
});

describe("connection configuration", () => {
  it("rejects invalid ports, empty vncHost, and incomplete key authentication", () => {
    const m = sampleMachine();
    expect(validateMachine(m)).toBeNull();
    expect(validateMachine({ ...m, vncPort: 0 })).not.toBeNull();
    expect(validateMachine({ ...m, vncHost: "" })).not.toBeNull();
    expect(validateMachine({ ...m, auth: "key" })).not.toBeNull();
    expect(validateMachine({ ...m, display: ":0; reboot" })).not.toBeNull();
  });

  it("ignores display format when direct mode is selected", () => {
    const m = { ...sampleMachine(), mode: "direct" as const, display: "" };
    expect(validateMachine(m)).toBeNull();
  });

  it("searches hosts and respects groups", () => {
    const m = sampleMachine();
    expect(filterMachines([m], "192.168", "实验室")).toHaveLength(1);
    expect(filterMachines([m], "WORKSTATION", "")).toHaveLength(1);
    expect(filterMachines([m], "", "其他")).toHaveLength(0);
  });
});

describe("host & snippet helpers", () => {
  it("defaults local host config to random password on port 5900", () => {
    expect(defaultHostConfig()).toEqual({
      port: 5900,
      useFixedPassword: false,
      serverPath: "",
      protocol: "h264",
    });
  });

  it("parses MISSING_VNC_TOOL error prefixes", () => {
    expect(
      parseMissingVncTool("MISSING_VNC_TOOL:x11vnc:远端未安装 x11vnc，无法共享 X11 桌面"),
    ).toEqual({
      tool: "x11vnc",
      message: "远端未安装 x11vnc，无法共享 X11 桌面",
    });
    expect(parseMissingVncTool("MISSING_VNC_TOOL:wayvnc")).toEqual({
      tool: "wayvnc",
      message: "远端未安装 wayvnc，无法共享桌面",
    });
    expect(parseMissingVncTool("SSH 认证失败")).toBeNull();
    expect(parseMissingVncTool("")).toBeNull();
  });

  it("round-trips share snippets and parses vncdock://, legacy desklink://, and host:port shorthands", () => {
    const json = buildHostShareSnippet({
      host: "100.64.0.12",
      port: 5901,
      os: "windows",
      name: "办公室主机",
    });
    expect(JSON.parse(json).vncdock).toBe(1);
    const parsed = parseMachineSnippet(json);
    expect(parsed).not.toBeNull();
    expect(parsed?.name).toBe("办公室主机");
    expect(parsed?.os).toBe("windows");
    expect(parsed?.mode).toBe("direct");
    expect(parsed?.host).toBe("100.64.0.12");
    expect(parsed?.vncPort).toBe(5901);

    // Backward-compatible legacy JSON snippet
    const legacyJson = parseMachineSnippet(
      '{"desklink":1,"name":"OldBox","os":"linux","mode":"direct","host":"10.0.0.5","vncPort":5902}',
    );
    expect(legacyJson?.name).toBe("OldBox");
    expect(legacyJson?.host).toBe("10.0.0.5");
    expect(legacyJson?.vncPort).toBe(5902);

    // Primary vncdock:// URI
    const vncdockUri = parseMachineSnippet(
      "vncdock://ssh?host=192.168.1.50&port=2222&user=dev&os=linux&name=DevBox",
    );
    expect(vncdockUri?.mode).toBe("ssh");
    expect(vncdockUri?.host).toBe("192.168.1.50");
    expect(vncdockUri?.sshPort).toBe(2222);
    expect(vncdockUri?.username).toBe("dev");
    expect(vncdockUri?.name).toBe("DevBox");

    // Backward-compatible legacy desklink:// URI
    const legacyUri = parseMachineSnippet(
      "desklink://direct?host=192.168.1.60&port=5905&os=macos&name=MacMini",
    );
    expect(legacyUri?.mode).toBe("direct");
    expect(legacyUri?.host).toBe("192.168.1.60");
    expect(legacyUri?.vncPort).toBe(5905);
    expect(legacyUri?.os).toBe("macos");
    expect(legacyUri?.name).toBe("MacMini");

    const shortParsed = parseMachineSnippet("192.168.1.20:5900");
    expect(shortParsed?.mode).toBe("direct");
    expect(shortParsed?.host).toBe("192.168.1.20");
    expect(shortParsed?.vncPort).toBe(5900);

    expect(parseMachineSnippet("not a valid snippet")).toBeNull();
    expect(parseMachineSnippet("{}")).toBeNull();
  });
});

describe("i18n helpers", () => {
  it("resolves language with configured -> stored -> browser priority (zh/en/ja/ko)", () => {
    expect(resolveLang("en", "zh", "zh-CN")).toBe("en");
    expect(resolveLang("ja", "en", "en-US")).toBe("ja");
    expect(resolveLang("ko", "zh", "zh-CN")).toBe("ko");
    expect(resolveLang("", "en", "zh-CN")).toBe("en");
    expect(resolveLang("", "ja", "zh-CN")).toBe("ja");
    expect(resolveLang("", null, "zh-TW")).toBe("zh");
    expect(resolveLang("", null, "ja-JP")).toBe("ja");
    expect(resolveLang("", null, "ko-KR")).toBe("ko");
    expect(resolveLang("", null, "fr-FR")).toBe("en");
    expect(resolveLang(undefined, undefined, undefined)).toBe("en");
  });

  it("ensures all 4 languages have complete, non-empty translations", () => {
    const baseKeys = Object.keys(dictionaries.zh).sort();
    for (const lang of SUPPORTED_LANGS) {
      const dict = dictionaries[lang];
      expect(Object.keys(dict).sort()).toEqual(baseKeys);
      for (const key of baseKeys) {
        expect(dict[key as keyof typeof dict].trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("interpolates variables and localizes validation and defaults across languages", () => {
    expect(translate("en", "topbar.activeCount", { count: 2 })).toBe("2 active");
    expect(translate("zh", "topbar.activeCount", { count: 2 })).toBe(
      "2 个活动连接",
    );
    expect(translate("ja", "topbar.activeCount", { count: 2 })).toBe("2 件接続中");
    expect(translate("ko", "topbar.activeCount", { count: 2 })).toBe("2개 연결 중");

    const bad = { ...sampleMachine(), name: "" };
    expect(validateMachine(bad, "zh")).toBe("请填写机器名称");
    expect(validateMachine(bad, "en")).toBe("Please enter a machine name");
    expect(validateMachine(bad, "ja")).toBe("マシン名を入力してください");
    expect(validateMachine(bad, "ko")).toBe("기기 이름을 입력하세요");

    expect(newMachine("en").group).toBe("My Devices");
    expect(newMachine("ja").group).toBe("マイデバイス");
    expect(newMachine("ko").group).toBe("내 기기");
  });
});

describe("display options", () => {
  it("defaults to 100% native DPI scaling and sane TigerVNC values", () => {
    expect(defaultDisplayOptions()).toEqual({
      dpiScaleMode: "native",
      remoteResize: false,
      viewOnly: false,
      fullScreen: false,
      encoding: "auto",
      compressLevel: 2,
      qualityLevel: 8,
    });
    expect(newMachine().displayOptions).toEqual(defaultDisplayOptions());
  });

  it("normalizes partial or invalid display options safely", () => {
    expect(normalizeDisplayOptions(undefined)).toEqual(defaultDisplayOptions());
    expect(
      normalizeDisplayOptions({
        dpiScaleMode: "system",
        encoding: "tight",
        compressLevel: 6,
        qualityLevel: 4,
        remoteResize: true,
        viewOnly: true,
        fullScreen: true,
      }),
    ).toEqual({
      dpiScaleMode: "system",
      encoding: "tight",
      compressLevel: 6,
      qualityLevel: 4,
      remoteResize: true,
      viewOnly: true,
      fullScreen: true,
    });
    expect(
      normalizeDisplayOptions({
        compressLevel: 99,
        qualityLevel: -1,
      }),
    ).toMatchObject({
      compressLevel: 2,
      qualityLevel: 8,
    });
  });
});

describe("native H.264 stream protocol helpers", () => {
  it("recognizes native and ssh-native modes in validation and helpers", () => {
    expect(isNativeMode("native")).toBe(true);
    expect(isNativeMode("ssh-native")).toBe(true);
    expect(isNativeMode("ssh")).toBe(false);
    expect(isSshMode("ssh-native")).toBe(true);
    expect(isSshMode("native")).toBe(false);

    const directNative = { ...sampleMachine(), mode: "native" as const, username: "" };
    expect(validateMachine(directNative)).toBeNull();

    const sshNativeNoUser = {
      ...sampleMachine(),
      mode: "ssh-native" as const,
      username: "",
    };
    expect(validateMachine(sshNativeNoUser)).not.toBeNull();
  });

  it("encodes pointer, key, and keyframe client messages with exact big-endian layout", () => {
    const ptr = encodePointerEvent(5, 1920, 1080, -120);
    expect(ptr.byteLength).toBe(8);
    const pv = new DataView(ptr.buffer);
    expect(pv.getUint8(0)).toBe(MSG_POINTER_EVENT);
    expect(pv.getUint8(1)).toBe(5);
    expect(pv.getUint16(2, false)).toBe(1920);
    expect(pv.getUint16(4, false)).toBe(1080);
    expect(pv.getInt16(6, false)).toBe(-120);

    const key = encodeKeyEvent(true, 0xff0d);
    expect(key.byteLength).toBe(6);
    const kv = new DataView(key.buffer);
    expect(kv.getUint8(0)).toBe(MSG_KEY_EVENT);
    expect(kv.getUint8(1)).toBe(1);
    expect(kv.getUint32(2, false)).toBe(0xff0d);

    const kf = encodeRequestKeyframe();
    expect(Array.from(kf)).toEqual([MSG_REQUEST_KEYFRAME]);
  });

  it("decodes ServerHello, VideoFrame, and Error binary messages", () => {
    const enc = new TextEncoder();
    const helloPayload = enc.encode(
      JSON.stringify({ width: 1920, height: 1080, fps: 20, codec: "h264" }),
    );
    const helloBuf = new Uint8Array(1 + helloPayload.length);
    helloBuf[0] = MSG_SERVER_HELLO;
    helloBuf.set(helloPayload, 1);
    expect(decodeServerMessage(helloBuf.buffer)).toEqual({
      type: "hello",
      hello: { width: 1920, height: 1080, fps: 20, codec: "h264" },
    });

    const frameBuf = new ArrayBuffer(14 + 4);
    const fv = new DataView(frameBuf);
    fv.setUint8(0, MSG_VIDEO_FRAME);
    fv.setUint8(1, 0x01);
    fv.setBigUint64(2, 123456n, false);
    fv.setUint16(10, 1280, false);
    fv.setUint16(12, 720, false);
    new Uint8Array(frameBuf, 14).set([0x00, 0x00, 0x00, 0x01]);
    const decoded = decodeServerMessage(frameBuf);
    expect(decoded?.type).toBe("frame");
    if (decoded?.type === "frame") {
      expect(decoded.keyframe).toBe(true);
      expect(decoded.timestampUs).toBe(123456);
      expect(decoded.width).toBe(1280);
      expect(decoded.height).toBe(720);
      expect(Array.from(decoded.data)).toEqual([0, 0, 0, 1]);
    }

    const errBytes = enc.encode("bad password");
    const errBuf = new Uint8Array(1 + errBytes.length);
    errBuf[0] = MSG_ERROR;
    errBuf.set(errBytes, 1);
    expect(decodeServerMessage(errBuf.buffer)).toEqual({
      type: "error",
      message: "bad password",
    });
  });

  it("parses Annex-B SPS codec string and maps DOM keys / buttons to X11 keysyms", () => {
    const sps = new Uint8Array([0, 0, 0, 1, 0x67, 0x42, 0xe0, 0x1f, 0xda]);
    expect(parseAvcCodecFromAnnexB(sps)).toBe("avc1.42e01f");
    expect(parseAvcCodecFromAnnexB(new Uint8Array([0, 0, 1, 0x65, 1, 2]))).toBeNull();

    expect(domKeyToX11Keysym({ key: "Enter" })).toBe(0xff0d);
    expect(domKeyToX11Keysym({ key: "a" })).toBe(0x61);
    expect(domKeyToX11Keysym({ key: "Shift", code: "ShiftRight" })).toBe(0xffe2);
    expect(domKeyToX11Keysym({ key: "中" })).toBe(0x01000000 | 0x4e2d);

    // DOM buttons: 1=L, 2=R, 4=M -> protocol: 1=L, 2=M, 4=R
    expect(domButtonsToProtocolMask(1)).toBe(1);
    expect(domButtonsToProtocolMask(2)).toBe(4);
    expect(domButtonsToProtocolMask(4)).toBe(2);
    expect(domButtonsToProtocolMask(3)).toBe(5);
  });
});
