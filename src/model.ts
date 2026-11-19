export type Machine = {
  id: string;
  name: string;
  group: string;
  os: string;
  host: string;
  mode: "ssh" | "direct";
  sshPort: number;
  username: string;
  auth: "password" | "key";
  keyPath: string;
  vncHost: string;
  vncPort: number;
  autoStart: boolean;
  vncAuth: "auto" | "password";
  display: string;
  xauthority: string;
  remotePasswordFile: string;
  viewerPath: string;
  note: string;
};

export type Settings = { viewerPath: string };

export type Config = {
  version: number;
  machines: Machine[];
  settings: Settings;
  knownHosts: Record<string, string>;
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

export const newMachine = (): Machine => ({
  id: crypto.randomUUID(),
  name: "",
  group: "我的设备",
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
  display: ":0",
  xauthority: "",
  remotePasswordFile: "~/.vnc/x11vnc.pass",
  viewerPath: "",
  note: "",
});

export const usesEphemeralVnc = (m: Machine) =>
  m.mode === "ssh" && m.autoStart && (m.vncAuth ?? "auto") === "auto";

export function validateMachine(m: Machine): string | null {
  if (!m.name.trim()) return "请填写机器名称";
  if (!m.host.trim() || /[\s/]/.test(m.host))
    return "请输入有效的 IP 地址或主机名";
  if (
    ![m.sshPort, m.vncPort].every(
      (n) => Number.isInteger(n) && n > 0 && n < 65536,
    )
  )
    return "端口必须为 1–65535 的整数";
  if (m.mode === "ssh" && !m.username.trim()) return "请填写 SSH 用户名";
  if (m.mode === "ssh" && !m.vncHost.trim()) return "请填写 SSH 侧 VNC 地址";
  if (m.mode === "ssh" && m.auth === "key" && !m.keyPath.trim())
    return "请选择私钥文件";
  if (m.autoStart && m.mode === "ssh" && !/^:\d+(\.\d+)?$/.test(m.display))
    return "显示号格式应为 :0 或 :1";
  return null;
}

export function isAdvancedValidationIssue(m: Machine): boolean {
  if (m.mode === "ssh" && !m.vncHost.trim()) return true;
  if (m.mode === "ssh" && (!Number.isInteger(m.vncPort) || m.vncPort <= 0 || m.vncPort >= 65536))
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
