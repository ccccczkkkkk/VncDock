import { Lang, translate } from "../i18n";
import { Session } from "../model";

export type Log = { id: string; time: number; message: string; seq?: number };
export type CredentialState = { sshSaved: boolean; vncSaved: boolean };

export const busy = (s?: Session) => !!s && !["idle", "error"].includes(s.phase);

export const statusLabel = (s?: Session, lang: Lang = "zh") =>
  !s || s.phase === "idle"
    ? translate(lang, "card.statusIdle")
    : s.phase === "error"
      ? translate(lang, "card.statusError")
      : s.phase === "viewer_running"
        ? translate(lang, "card.statusConnected")
        : translate(lang, "card.statusConnecting");

export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);
