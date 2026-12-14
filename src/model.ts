import { Lang, translate } from "./i18n";

export type DpiScaleMode = "native" | "system";
export type VncEncoding = "auto" | "tight" | "zrle" | "hextile" | "raw";

export type DisplayOptions = {
  dpiScaleMode: DpiScaleMode;
  remoteResize: boolean;
  viewOnly: boolean;
  fullScreen: boolean;
  encoding: VncEncoding;
  compressLevel: number;
  qualityLevel: number;
};

export const defaultDisplayOptions = (): DisplayOptions => ({
  dpiScaleMode: "native",
  remoteResize: false,
  viewOnly: false,
  fullScreen: false,
  encoding: "auto",
  compressLevel: 2,
  qualityLevel: 8,
});

export function normalizeDisplayOptions(
  d?: Partial<DisplayOptions> | null,
): DisplayOptions {
  const base = defaultDisplayOptions();
  if (!d) return base;
  const dpiScaleMode: DpiScaleMode =
    d.dpiScaleMode === "system" ? "system" : "native";
  const encoding: VncEncoding =
    d.encoding === "tight" ||
    d.encoding === "zrle" ||
    d.encoding === "hextile" ||
    d.encoding === "raw"
      ? d.encoding
      : "auto";
  const clampLevel = (v: unknown, fallback: number) =>
    typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 9
      ? v
      : fallback;
  return {
    dpiScaleMode,
    remoteResize: typeof d.remoteResize === "boolean" ? d.remoteResize : base.remoteResize,
    viewOnly: typeof d.viewOnly === "boolean" ? d.viewOnly : base.viewOnly,
    fullScreen: typeof d.fullScreen === "boolean" ? d.fullScreen : base.fullScreen,
    encoding,
    compressLevel: clampLevel(d.compressLevel, base.compressLevel),
    qualityLevel: clampLevel(d.qualityLevel, base.qualityLevel),
  };
}

export type MachineMode = "ssh" | "direct" | "native" | "ssh-native";
export type HostProtocol = "h264" | "vnc";

export const isSshMode = (mode: MachineMode) =>
  mode === "ssh" || mode === "ssh-native";

export const isNativeMode = (mode: MachineMode) =>
  mode === "native" || mode === "ssh-native";

export type NativeStreamInfo = {
  id: string;
  machineName: string;
  wsUrl: string;
  width: number;
  height: number;
  fps: number;
  codec: string;
};

export type Machine = {
  id: string;
  name: string;
  group: string;
  os: string;
  host: string;
  mode: MachineMode;
  sshPort: number;
  username: string;
  auth: "password" | "key";
  keyPath: string;
  vncHost: string;
  vncPort: number;
  autoStart: boolean;
  vncAuth: "auto" | "password";
  forceTcp?: boolean;
  displayOptions?: DisplayOptions;
  display: string;
  xauthority: string;
  remotePasswordFile: string;
  viewerPath: string;
  note: string;
};

export type Settings = {
  viewerPath: string;
  language?: "" | "zh" | "en" | "ja" | "ko";
};

export type HostConfig = {
  port: number;
  useFixedPassword: boolean;
  serverPath: string;
  protocol?: HostProtocol;
};

export type HostStatus = {
  running: boolean;
  platform: string;
  desktopEnv: string;
  backend: string;
  installed: boolean;
  port: number;
  currentPassword: string | null;
  detail: string;
  missingTool: string | null;
  fixedPasswordSaved: boolean;
};

export const defaultHostConfig = (): HostConfig => ({
  port: 5900,
  useFixedPassword: false,
  serverPath: "",
  protocol: "h264",
});

export type Config = {
  version: number;
  machines: Machine[];
  settings: Settings;
  knownHosts: Record<string, string>;
  host: HostConfig;
};

export type Session = {
  id: string;
  phase: string;
  detail: string;
  localPort?: number;
  startedAt: number;
};

export type Credentials = {
  sshPassword: string;
  vncPassword: string;
  remember: boolean;
};

export const newMachine = (lang: Lang = "zh"): Machine => ({
  id: crypto.randomUUID(),
  name: "",
  group: translate(lang, "app.defaultGroup"),
  os: "linux",
  host: "",
  mode: "ssh",
  sshPort: 22,
  username: "",
  auth: "password",
  keyPath: "",
  vncHost: "127.0.0.1",
  vncPort: 5900,
  autoStart: false,
  vncAuth: "auto",
  forceTcp: false,
  displayOptions: defaultDisplayOptions(),
  display: ":0",
  xauthority: "",
  remotePasswordFile: "~/.vnc/x11vnc.pass",
  viewerPath: "",
  note: "",
});

export const usesEphemeralVnc = (m: Machine) =>
  m.mode === "ssh" && m.autoStart && (m.vncAuth ?? "auto") === "auto";

export function validateMachine(m: Machine, lang: Lang = "zh"): string | null {
  if (!m.name.trim()) return translate(lang, "validate.name");
  if (!m.host.trim() || /[\s/]/.test(m.host))
    return translate(lang, "validate.host");
  if (
    ![m.sshPort, m.vncPort].every(
      (n) => Number.isInteger(n) && n > 0 && n < 65536,
    )
  )
    return translate(lang, "validate.port");
  if (isSshMode(m.mode) && !m.username.trim())
    return translate(lang, "validate.username");
  if (isSshMode(m.mode) && !m.vncHost.trim())
    return translate(lang, "validate.vncHost");
  if (isSshMode(m.mode) && m.auth === "key" && !m.keyPath.trim())
    return translate(lang, "validate.keyPath");
  if (m.autoStart && m.mode === "ssh" && !/^:\d+(\.\d+)?$/.test(m.display))
    return translate(lang, "validate.display");
  return null;
}

export function isAdvancedValidationIssue(m: Machine): boolean {
  if (isSshMode(m.mode) && !m.vncHost.trim()) return true;
  if (
    isSshMode(m.mode) &&
    (!Number.isInteger(m.vncPort) || m.vncPort <= 0 || m.vncPort >= 65536)
  )
    return true;
  if (m.autoStart && m.mode === "ssh" && !/^:\d+(\.\d+)?$/.test(m.display))
    return true;
  return false;
}

export function filterMachines(
  machines: Machine[],
  query: string,
  group: string,
) {
  const q = query.toLowerCase().trim();
  return machines.filter(
    (m) =>
      (!group || m.group === group) &&
      [m.name, m.host, m.username, m.note, m.group]
        .join(" ")
        .toLowerCase()
        .includes(q),
  );
}

export function parseMissingVncTool(
  detail?: string | null,
  lang: Lang = "zh",
): { tool: string; message: string } | null {
  if (!detail) return null;
  const trimmed = detail.trim();
  const prefix = "MISSING_VNC_TOOL:";
  if (!trimmed.startsWith(prefix)) return null;
  const rest = trimmed.slice(prefix.length);
  const idx = rest.indexOf(":");
  const tool = (idx >= 0 ? rest.slice(0, idx) : rest).trim();
  if (!tool) return null;
  const message =
    (idx >= 0 ? rest.slice(idx + 1).trim() : "") ||
    translate(lang, "missingTool.fallback", { tool });
  return { tool, message };
}

export function normalizeOs(os?: string): "linux" | "windows" | "macos" {
  const lower = (os ?? "").toLowerCase();
  if (lower.includes("win")) return "windows";
  if (lower.includes("mac") || lower.includes("darwin") || lower.includes("osx"))
    return "macos";
  return "linux";
}

export function buildHostShareSnippet(opts: {
  host?: string;
  port: number;
  os: string;
  name?: string;
  mode?: MachineMode;
}): string {
  const payload = {
    vncdock: 1,
    name: opts.name?.trim() || "Local Desktop",
    os: normalizeOs(opts.os),
    mode: opts.mode ?? ("direct" as const),
    host: (opts.host ?? "").trim(),
    vncPort: Number.isInteger(opts.port) && opts.port > 0 && opts.port < 65536 ? opts.port : 5900,
  };
  return JSON.stringify(payload);
}

function normalizeMode(raw: unknown): MachineMode {
  if (raw === "ssh" || raw === "direct" || raw === "native" || raw === "ssh-native") {
    return raw;
  }
  return "direct";
}

export function parseMachineSnippet(
  raw: string,
  lang: Lang = "zh",
): Machine | null {
  const text = raw.trim();
  if (!text) return null;

  // 1. JSON snippet (produced by VncDock, legacy DeskLink, or compatible object)
  if (text.startsWith("{")) {
    try {
      const obj = JSON.parse(text) as Record<string, unknown>;
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
      const hasKnownField =
        "vncdock" in obj ||
        "desklink" in obj ||
        "host" in obj ||
        "vncPort" in obj ||
        "sshPort" in obj ||
        "mode" in obj;
      if (!hasKnownField) return null;

      const base = newMachine(lang);
      const mode = normalizeMode(obj.mode);
      const os = normalizeOs(typeof obj.os === "string" ? obj.os : base.os);
      const host = typeof obj.host === "string" ? obj.host.trim() : "";
      const vncPort =
        typeof obj.vncPort === "number" &&
        Number.isInteger(obj.vncPort) &&
        obj.vncPort > 0 &&
        obj.vncPort < 65536
          ? obj.vncPort
          : typeof obj.port === "number" &&
              Number.isInteger(obj.port) &&
              obj.port > 0 &&
              obj.port < 65536
            ? obj.port
            : 5900;
      const sshPort =
        typeof obj.sshPort === "number" &&
        Number.isInteger(obj.sshPort) &&
        obj.sshPort > 0 &&
        obj.sshPort < 65536
          ? obj.sshPort
          : 22;
      const name =
        typeof obj.name === "string" && obj.name.trim()
          ? obj.name.trim()
          : host || translate(lang, "paste.defaultMachineName");
      const username =
        typeof obj.username === "string" ? obj.username.trim() : "";
      const group =
        typeof obj.group === "string" && obj.group.trim()
          ? obj.group.trim()
          : base.group;
      const note = typeof obj.note === "string" ? obj.note.trim() : "";

      return {
        ...base,
        name,
        group,
        os,
        host,
        mode,
        sshPort,
        vncPort,
        username,
        autoStart: typeof obj.autoStart === "boolean" ? obj.autoStart : false,
        note,
      };
    } catch {
      return null;
    }
  }

  // 2. vncdock:// or legacy desklink:// URI format
  if (/^(?:vncdock|desklink):\/\//i.test(text)) {
    try {
      const url = new URL(text);
      const mode = normalizeMode(url.hostname.toLowerCase());
      const params = url.searchParams;
      const host = (params.get("host") ?? "").trim();
      const portParam = Number(params.get("port") ?? "");
      const vncPortParam = Number(params.get("vncPort") ?? "");
      const sshPortParam = Number(params.get("sshPort") ?? "");
      const vncPort =
        Number.isInteger(vncPortParam) && vncPortParam > 0 && vncPortParam < 65536
          ? vncPortParam
          : !isSshMode(mode) &&
              Number.isInteger(portParam) &&
              portParam > 0 &&
              portParam < 65536
            ? portParam
            : 5900;
      const sshPort =
        Number.isInteger(sshPortParam) && sshPortParam > 0 && sshPortParam < 65536
          ? sshPortParam
          : isSshMode(mode) &&
              Number.isInteger(portParam) &&
              portParam > 0 &&
              portParam < 65536
            ? portParam
            : 22;
      const base = newMachine(lang);
      return {
        ...base,
        name:
          (params.get("name") ?? "").trim() ||
          host ||
          translate(lang, "paste.defaultMachineName"),
        os: normalizeOs(params.get("os") ?? undefined),
        mode,
        host,
        vncPort,
        sshPort,
        username: (params.get("user") ?? params.get("username") ?? "").trim(),
        note: (params.get("note") ?? "").trim(),
      };
    } catch {
      return null;
    }
  }

  // 3. Simple host:port shorthand (e.g., 100.64.0.5:5900 or my-pc.local:5901)
  const hostPortMatch = text.match(/^([a-zA-Z0-9._-]+):(\d{1,5})$/);
  if (hostPortMatch) {
    const host = hostPortMatch[1];
    const port = Number(hostPortMatch[2]);
    if (Number.isInteger(port) && port > 0 && port < 65536) {
      const base = newMachine(lang);
      return {
        ...base,
        name: host,
        mode: "direct",
        host,
        vncPort: port,
      };
    }
  }

  return null;
}
