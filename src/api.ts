import { invoke, isTauri } from "@tauri-apps/api/core";
import { detectInitialLang, isLang, translate } from "./i18n";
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
      group: "Lab",
      host: "192.168.10.24",
      username: "ubuntu",
      autoStart: true,
      note: "X11 · 5900",
    },
  ],
  settings: {
    viewerPath: "C:\\Program Files\\TigerVNC\\vncviewer.exe",
    language: "",
  },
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
  detail: "",
  missingTool: null,
  fixedPasswordSaved: false,
};

function currentDemoLang() {
  return detectInitialLang(demo.settings.language);
}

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
  const lang = currentDemoLang();
  if (command === "load_config") return structuredClone(demo) as T;
  if (command === "get_sessions" || command === "get_logs") return [] as T;
  if (command === "data_location")
    return translate(lang, "api.previewDataLocation") as T;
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
  if (command === "set_language") {
    const next = args.language;
    if (typeof next === "string" && isLang(next)) {
      demo.settings.language = next;
      if (!demoHostStatus.running) {
        demoHostStatus.detail = "";
      }
    }
    return undefined as T;
  }
  if (command === "get_host_status") {
    return structuredClone({
      ...demoHostStatus,
      detail:
        demoHostStatus.detail || translate(lang, "api.previewHostDetail"),
    }) as T;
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
      detail: translate(lang, "api.previewStarted", { port: demo.host.port }),
    };
    return structuredClone(demoHostStatus) as T;
  }
  if (command === "stop_host") {
    demoHostStatus = {
      ...demoHostStatus,
      running: false,
      currentPassword: null,
      detail: translate(lang, "api.previewStopped"),
    };
    return structuredClone(demoHostStatus) as T;
  }
  if (command === "refresh_host_password") {
    if (!demoHostStatus.running || demo.host.useFixedPassword) {
      throw new Error(translate(lang, "api.previewRefreshError"));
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
      detail: translate(lang, "api.previewInstalled", {
        tool: String(args.tool ?? ""),
      }),
    };
    return structuredClone(demoHostStatus) as T;
  }
  if (command === "credential_state")
    return { sshSaved: false, vncSaved: false } as T;
  if (command === "forget_credential" || command === "forget_credentials")
    return undefined as T;
  throw new Error(translate(lang, "api.desktopOnly"));
}
