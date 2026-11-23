import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  Config,
  HostConfig,
  HostStatus,
  defaultHostConfig,
  newMachine,
} from "./model";

export const native = isTauri();

const demo: Config = {
  version: 1,
  machines: [
    {
      ...newMachine(),
      id: "demo-linux",
      name: "Ubuntu Workstation",
      group: "实验室",
      host: "192.168.10.24",
      username: "ubuntu",
      autoStart: true,
      note: "X11 · 5900",
    },
  ],
  settings: { viewerPath: "C:\\Program Files\\TigerVNC\\vncviewer.exe" },
  knownHosts: {},
  host: defaultHostConfig(),
};

let demoHostStatus: HostStatus = {
  running: false,
  platform: "windows",
  desktopEnv: "Windows Desktop",
  backend: "TigerVNC Server",
  installed: true,
  port: 5900,
  currentPassword: null,
  detail: "浏览器预览模式 · 本机被控未启动",
  missingTool: null,
  fixedPasswordSaved: false,
};

function randomPreviewPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

// Browser preview deliberately cannot connect or persist credentials.
export async function call<T>(
  command: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  if (native) return invoke<T>(command, args);
  if (command === "load_config") return structuredClone(demo) as T;
  if (command === "get_sessions" || command === "get_logs") return [] as T;
  if (command === "data_location") return "浏览器预览 · 数据不写入磁盘" as T;
  if (command === "save_machine") {
    const m = args.machine as Config["machines"][number];
    const idx = demo.machines.findIndex((x) => x.id === m.id);
    if (idx >= 0) demo.machines[idx] = m;
    else demo.machines.push(m);
    return structuredClone(demo) as T;
  }
  if (command === "delete_machine") {
    demo.machines = demo.machines.filter((x) => x.id !== args.id);
    return structuredClone(demo) as T;
  }
  if (command === "save_settings") {
    demo.settings = args.settings as Config["settings"];
    return structuredClone(demo) as T;
  }
  if (command === "get_host_status") {
    return structuredClone(demoHostStatus) as T;
  }
  if (command === "save_host_config") {
    const next = args.host as HostConfig;
    demo.host = { ...next };
    demoHostStatus.port = next.port;
    if (typeof args.fixedPassword === "string" && args.fixedPassword.length > 0) {
      demoHostStatus.fixedPasswordSaved = true;
    }
    return structuredClone(demo) as T;
  }
  if (command === "start_host") {
    demoHostStatus = {
      ...demoHostStatus,
      running: true,
      port: demo.host.port,
      currentPassword: demo.host.useFixedPassword
        ? null
        : randomPreviewPassword(),
      detail: `已在端口 ${demo.host.port} 启动（预览模拟）`,
    };
    return structuredClone(demoHostStatus) as T;
  }
  if (command === "stop_host") {
    demoHostStatus = {
      ...demoHostStatus,
      running: false,
      currentPassword: null,
      detail: "已停止被控服务",
    };
    return structuredClone(demoHostStatus) as T;
  }
  if (command === "refresh_host_password") {
    if (!demoHostStatus.running || demo.host.useFixedPassword) {
      throw new Error("仅在随机密码运行状态下可刷新密码");
    }
    demoHostStatus = {
      ...demoHostStatus,
      currentPassword: randomPreviewPassword(),
    };
    return structuredClone(demoHostStatus) as T;
  }
  if (command === "install_local_vnc") {
    demoHostStatus = {
      ...demoHostStatus,
      installed: true,
      missingTool: null,
      detail: `已安装 ${String(args.tool ?? "")}（预览模拟）`,
    };
    return structuredClone(demoHostStatus) as T;
  }
  if (command === "credential_state")
    return { sshSaved: false, vncSaved: false } as T;
  if (command === "forget_credential" || command === "forget_credentials")
    return undefined as T;
  throw new Error("请在桌面应用中执行此操作");
}
