import { describe, expect, it } from "vitest";
import { filterMachines, newMachine, validateMachine } from "./model";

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
