import { describe, expect, it } from "vitest";
import {
  buildHostShareSnippet,
  defaultHostConfig,
  filterMachines,
  newMachine,
  parseMachineSnippet,
  parseMissingVncTool,
  validateMachine,
} from "./model";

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

  it("round-trips share snippets and parses URI / host:port shorthands", () => {
    const json = buildHostShareSnippet({
      host: "100.64.0.12",
      port: 5901,
      os: "windows",
      name: "办公室主机",
    });
    const parsed = parseMachineSnippet(json);
    expect(parsed).not.toBeNull();
    expect(parsed?.name).toBe("办公室主机");
    expect(parsed?.os).toBe("windows");
    expect(parsed?.mode).toBe("direct");
    expect(parsed?.host).toBe("100.64.0.12");
    expect(parsed?.vncPort).toBe(5901);

    const uriParsed = parseMachineSnippet(
      "desklink://ssh?host=192.168.1.50&port=2222&user=dev&os=linux&name=DevBox",
    );
    expect(uriParsed?.mode).toBe("ssh");
    expect(uriParsed?.host).toBe("192.168.1.50");
    expect(uriParsed?.sshPort).toBe(2222);
    expect(uriParsed?.username).toBe("dev");
    expect(uriParsed?.name).toBe("DevBox");

    const shortParsed = parseMachineSnippet("192.168.1.20:5900");
    expect(shortParsed?.mode).toBe("direct");
    expect(shortParsed?.host).toBe("192.168.1.20");
    expect(shortParsed?.vncPort).toBe(5900);

    expect(parseMachineSnippet("not a valid snippet")).toBeNull();
    expect(parseMachineSnippet("{}")).toBeNull();
  });
});
