import { Session } from "../model";

export type Log = { id: string; time: number; message: string; seq?: number };
export type CredentialState = { sshSaved: boolean; vncSaved: boolean };

export const busy = (s?: Session) => !!s && !["idle", "error"].includes(s.phase);

export const statusLabel = (s?: Session) =>
  !s || s.phase === "idle"
    ? "未连接"
    : s.phase === "error"
      ? "失败"
      : s.phase === "viewer_running"
        ? "已连接"
        : "连接中";

export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);
