import { useEffect, useRef } from "react";
import {
  AlertCircle,
  ArrowRight,
  Clock3,
  Copy,
  Download,
  Ellipsis,
  Folder,
  Globe2,
  Link2,
  LoaderCircle,
  LockKeyhole,
  Monitor,
  Settings2,
  Trash2,
  Unplug,
} from "lucide-react";
import { useI18n } from "../i18n";
import { Machine, Session, isSshMode, parseMissingVncTool } from "../model";
import { busy, statusLabel } from "./shared";

export function MachineCard({
  machine: m,
  session: s,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  onConnect,
  onDisconnect,
  onEdit,
  onDuplicate,
  onViewLogs,
  onDelete,
  onCopyHost,
  onInstallTool,
}: {
  machine: Machine;
  session?: Session;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onViewLogs: () => void;
  onDelete: () => void;
  onCopyHost: () => void;
  onInstallTool?: (tool: string) => void;
}) {
  const { lang, t } = useI18n();
  const menuRef = useRef<HTMLDivElement>(null);
  const isBusy = busy(s);
  const opened = s?.phase === "viewer_running";

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onCloseMenu();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMenu();
    };
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen, onCloseMenu]);

  const sshMode = isSshMode(m.mode);
  const port = sshMode ? m.sshPort : m.vncPort;
  const modeLabel =
    m.mode === "ssh"
      ? t("card.modeSsh")
      : m.mode === "ssh-native"
        ? t("card.modeSshNative")
        : m.mode === "native"
          ? t("card.modeNative")
          : t("card.modeDirect");

  return (
    <article className={`machine-card ${opened ? "connected" : ""}`}>
      <div className="card-top">
        <span className={`os-icon ${m.os}`}>
          <Monitor size={20} />
        </span>
        <span
          className={`status ${
            opened
              ? "green"
              : s?.phase === "error"
                ? "red"
                : isBusy
                  ? "amber"
                  : ""
          }`}
        >
          <span />
          {statusLabel(s, lang)}
        </span>
        <div className="card-menu" ref={menuRef}>
          <button
            type="button"
            className="icon-btn"
            aria-label={t("card.manageAria", { name: m.name })}
            aria-expanded={menuOpen}
            onClick={onToggleMenu}
          >
            <Ellipsis size={18} />
          </button>
          {menuOpen && (
            <div className="dropdown">
              <button
                type="button"
                onClick={() => {
                  onEdit();
                  onCloseMenu();
                }}
              >
                <Settings2 size={14} />
                {t("card.edit")}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDuplicate();
                  onCloseMenu();
                }}
              >
                <Copy size={14} />
                {t("card.duplicate")}
              </button>
              <button
                type="button"
                onClick={() => {
                  onViewLogs();
                  onCloseMenu();
                }}
              >
                <Clock3 size={14} />
                {t("card.logs")}
              </button>
              <button
                type="button"
                className="danger-text"
                disabled={isBusy}
                onClick={() => {
                  onDelete();
                  onCloseMenu();
                }}
              >
                <Trash2 size={14} />
                {t("card.delete")}
              </button>
            </div>
          )}
        </div>
      </div>

      <h3 title={m.name}>{m.name}</h3>
      {m.note ? (
        <p className="card-note" title={m.note}>
          {m.note}
        </p>
      ) : (
        <p className="card-note muted-empty">
          {m.os === "windows" ? "Windows" : m.os === "macos" ? "macOS" : "Linux"}
        </p>
      )}

      <button
        type="button"
        className="connection-address"
        title={t("card.copyHostTitle")}
        onClick={onCopyHost}
      >
        <span className="tiny-dot" />
        <code>{m.host}</code>
        <span className="port-num">:{port}</span>
      </button>

      <div className="card-details">
        <span>
          <Folder size={12} />
          {m.group || t("app.ungrouped")}
        </span>
        <span>
          {sshMode ? <LockKeyhole size={12} /> : <Globe2 size={12} />}
          {modeLabel}
        </span>
      </div>

      <div className="card-footer">
        <span className="card-user">
          {sshMode ? (
            <>
              <span className="user-avatar">
                {m.username.slice(0, 1).toUpperCase()}
              </span>
              <span className="user-name">{m.username}</span>
            </>
          ) : (
            <>
              <Monitor size={13} />
              <span className="user-name">{t("card.directLabel")}</span>
            </>
          )}
        </span>
        <button
          type="button"
          className={isBusy ? "secondary small" : "connect-btn"}
          onClick={isBusy ? onDisconnect : onConnect}
        >
          {isBusy ? (
            opened ? (
              <>
                <Unplug size={14} />
                {t("card.disconnect")}
              </>
            ) : (
              <>
                <LoaderCircle className="spin" size={14} />
                {t("card.cancel")}
              </>
            )
          ) : (
            <>
              {t("card.connect")}
              <ArrowRight size={15} />
            </>
          )}
        </button>
      </div>

      {s && s.phase !== "idle" && (() => {
        const missing =
          s.phase === "error" ? parseMissingVncTool(s.detail, lang) : null;
        const displayDetail = missing ? missing.message : s.detail;
        return (
          <div
            className={`session-detail ${s.phase === "error" ? "error" : ""}`}
            title={displayDetail}
          >
            {s.phase === "error" ? <AlertCircle size={13} /> : <Link2 size={13} />}
            <span>{displayDetail}</span>
            {s.phase === "error" && (
              <div className="session-detail-actions">
                {missing && onInstallTool ? (
                  <button
                    type="button"
                    className="session-detail-install"
                    onClick={() => onInstallTool(missing.tool)}
                  >
                    <Download size={11} />
                    {t("card.installTool", { tool: missing.tool })}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="session-detail-action"
                    onClick={onEdit}
                  >
                    {t("card.editConfig")}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })()}
    </article>
  );
}
