import { invoke, isTauri } from "@tauri-apps/api/core";
import { Config, newMachine } from "./model";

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
};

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
  if (command === "credential_state")
    return { sshSaved: false, vncSaved: false } as T;
  if (command === "forget_credential" || command === "forget_credentials")
    return undefined as T;
  throw new Error("请在桌面应用中执行此操作");
}
