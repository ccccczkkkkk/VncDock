import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FolderOpen,
  KeyRound,
  LoaderCircle,
  Monitor,
  Power,
  RefreshCw,
  Share2,
  Shield,
} from "lucide-react";
import { call, native } from "../api";
import { useI18n } from "../i18n";
import {
  Config,
  HostConfig,
  HostProtocol,
  HostStatus,
  buildHostShareSnippet,
  defaultHostConfig,
} from "../model";
import { Field, Modal } from "./Modal";
import { errorMessage } from "./shared";

const INSTALLABLE_LINUX_TOOLS = new Set(["x11vnc", "wayvnc", "krfb"]);

function platformLabel(platform: string, fallback: string): string {
  const lower = platform.toLowerCase();
  if (lower.includes("win")) return "Windows";
  if (lower.includes("mac") || lower.includes("darwin")) return "macOS";
  if (lower.includes("linux")) return "Linux";
  return platform || fallback;
}

export function HostView({
  config,
  status,
  onConfig,
  onStatus,
  notify,
}: {
  config: Config;
  status: HostStatus | null;
  onConfig: (c: Config) => void;
  onStatus: (s: HostStatus) => void;
  notify: (s: string) => void;
}) {
  const { t } = useI18n();
  const initialHost = config.host ?? defaultHostConfig();
  const [portText, setPortText] = useState(String(initialHost.port || 5900));
  const [protocol, setProtocol] = useState<HostProtocol>(
    initialHost.protocol === "vnc" ? "vnc" : "h264",
  );
  const [useFixedPassword, setUseFixedPassword] = useState(
    initialHost.useFixedPassword,
  );
  const [serverPath, setServerPath] = useState(initialHost.serverPath);
  const [fixedPassword, setFixedPassword] = useState("");
  const [pwTruncatedWarn, setPwTruncatedWarn] = useState(false);

  const [shareHost, setShareHost] = useState("");
  const [shareName, setShareName] = useState("");

  const [working, setWorking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshingPw, setRefreshingPw] = useState(false);
  const [error, setError] = useState("");

  // Local Linux VNC tool install modal state
  const [installTool, setInstallTool] = useState<string | null>(null);
  const [sudoPassword, setSudoPassword] = useState("");
  const [installing, setInstalling] = useState(false);
  const [installError, setInstallError] = useState("");

  useEffect(() => {
    const h = config.host ?? defaultHostConfig();
    setPortText(String(h.port || 5900));
    setProtocol(h.protocol === "vnc" ? "vnc" : "h264");
    setUseFixedPassword(h.useFixedPassword);
    setServerPath(h.serverPath);
  }, [config.host]);

  const parsedPort = portText === "" ? 0 : Number(portText);
  const portValid =
    Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536;

  const isMac = (status?.platform ?? "").toLowerCase().includes("mac");
  const macLegacyVnc = isMac && protocol === "vnc";
  const running = !!status?.running;
  const canInstallMissing =
    !!status?.missingTool && INSTALLABLE_LINUX_TOOLS.has(status.missingTool);

  const dirty =
    parsedPort !== initialHost.port ||
    protocol !== (initialHost.protocol === "vnc" ? "vnc" : "h264") ||
    useFixedPassword !== initialHost.useFixedPassword ||
    serverPath.trim() !== initialHost.serverPath.trim() ||
    fixedPassword.length > 0;

  async function saveConfig(): Promise<boolean> {
    if (!portValid) {
      setError(t("host.portInvalid"));
      return false;
    }
    if (
      useFixedPassword &&
      !fixedPassword &&
      !status?.fixedPasswordSaved
    ) {
      setError(t("host.fixedPwRequired"));
      return false;
    }
    setSaving(true);
    setError("");
    try {
      const nextHost: HostConfig = {
        port: parsedPort,
        useFixedPassword,
        serverPath: serverPath.trim(),
        protocol,
      };
      const updated = await call<Config>("save_host_config", {
        host: nextHost,
        fixedPassword: fixedPassword || null,
      });
      onConfig(updated);
      setFixedPassword("");
      setPwTruncatedWarn(false);
      const latestStatus = await call<HostStatus>("get_host_status");
      onStatus(latestStatus);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveClick() {
    if (await saveConfig()) {
      notify(t("host.configSaved"));
    }
  }

  async function toggleHost() {
    if (working || saving) return;
    setError("");
    if (running) {
      setWorking(true);
      try {
        const next = await call<HostStatus>("stop_host");
        onStatus(next);
        notify(t("host.stopped"));
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setWorking(false);
      }
      return;
    }

    // Save pending edits before starting
    if (dirty) {
      const ok = await saveConfig();
      if (!ok) return;
    } else if (
      useFixedPassword &&
      !fixedPassword &&
      !status?.fixedPasswordSaved
    ) {
      setError(t("host.fixedPwRequired"));
      return;
    }

    setWorking(true);
    try {
      const next = await call<HostStatus>("start_host");
      onStatus(next);
      notify(t("host.started"));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setWorking(false);
    }
  }

  async function refreshStatus() {
    setWorking(true);
    setError("");
    try {
      const next = await call<HostStatus>("get_host_status");
      onStatus(next);
      notify(next.running ? t("host.macRunning") : t("host.macStopped"));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setWorking(false);
    }
  }

  async function refreshPassword() {
    if (refreshingPw || !running || useFixedPassword) return;
    setRefreshingPw(true);
    setError("");
    try {
      const next = await call<HostStatus>("refresh_host_password");
      onStatus(next);
      notify(t("host.pwRefreshed"));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setRefreshingPw(false);
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify(label);
    } catch {
      notify(text);
    }
  }

  async function copyShareConfig() {
    const snippet = buildHostShareSnippet({
      host: shareHost,
      port: portValid ? parsedPort : status?.port || 5900,
      os: status?.platform || "linux",
      name: shareName || t("host.defaultShareName"),
      mode: protocol === "h264" ? "native" : "direct",
    });
    await copyText(snippet, t("host.shareCopied"));
  }

  async function pickServerBinary() {
    if (!native) return;
    const picked = await open({ multiple: false, directory: false });
    if (picked) setServerPath(picked);
  }

  async function submitLocalInstall() {
    if (!installTool || installing) return;
    if (!sudoPassword) {
      setInstallError(t("host.sudoRequired"));
      return;
    }
    setInstalling(true);
    setInstallError("");
    try {
      const next = await call<HostStatus>("install_local_vnc", {
        sudoPassword,
        tool: installTool,
      });
      onStatus(next);
      setInstallTool(null);
      setSudoPassword("");
      notify(t("host.installedTool", { tool: installTool }));
    } catch (e) {
      setInstallError(errorMessage(e));
    } finally {
      setInstalling(false);
    }
  }

  return (
    <div className="host-layout">
      {/* Status Hero Card */}
      <section className={`host-card host-status-card ${running ? "running" : ""}`}>
        <div className="host-status-top">
          <div className="host-status-identity">
            <span className={`host-badge-icon ${running ? "active" : ""}`}>
              <Monitor size={20} />
            </span>
            <div>
              <div className="host-status-heading">
                <h2>
                  {running ? t("host.runningTitle") : t("host.stoppedTitle")}
                </h2>
                <span className={`status ${running ? "green" : ""}`}>
                  <span />
                  {running
                    ? t("host.listeningPort", {
                        port: status?.port ?? parsedPort,
                      })
                    : t("host.stoppedBadge")}
                </span>
              </div>
              <p className="host-status-sub">
                {status ? (
                  <>
                    <span>
                      {platformLabel(status.platform, t("host.unknownOs"))}
                    </span>
                    {status.desktopEnv && (
                      <>
                        <span className="sep">·</span>
                        <span>{status.desktopEnv}</span>
                      </>
                    )}
                    {status.backend && (
                      <>
                        <span className="sep">·</span>
                        <span>{status.backend}</span>
                      </>
                    )}
                  </>
                ) : (
                  t("host.detecting")
                )}
              </p>
            </div>
          </div>

          <div className="host-status-actions">
            {macLegacyVnc ? (
              <button
                type="button"
                className="secondary"
                disabled={working}
                onClick={refreshStatus}
              >
                {working ? (
                  <LoaderCircle className="spin" size={15} />
                ) : (
                  <RefreshCw size={15} />
                )}
                {t("host.checkStatus")}
              </button>
            ) : (
              <button
                type="button"
                className={running ? "danger" : "primary"}
                disabled={working || saving}
                onClick={toggleHost}
              >
                {working ? (
                  <LoaderCircle className="spin" size={15} />
                ) : (
                  <Power size={15} />
                )}
                {running ? t("host.stopBtn") : t("host.startBtn")}
              </button>
            )}
          </div>
        </div>

        {status?.detail && (
          <div className="host-status-detail">{status.detail}</div>
        )}

        {/* Current Random Password Banner when running */}
        {running && !useFixedPassword && status?.currentPassword && (
          <div className="host-password-box">
            <div className="host-password-meta">
              <KeyRound size={15} />
              <span>{t("host.randomPwLabel")}</span>
            </div>
            <code className="host-password-code">{status.currentPassword}</code>
            <div className="host-password-actions">
              <button
                type="button"
                className="secondary small"
                onClick={() =>
                  copyText(status.currentPassword!, t("host.pwCopied"))
                }
              >
                <Copy size={13} />
                {t("host.copy")}
              </button>
              <button
                type="button"
                className="secondary small"
                disabled={refreshingPw}
                onClick={refreshPassword}
              >
                {refreshingPw ? (
                  <LoaderCircle className="spin" size={13} />
                ) : (
                  <RefreshCw size={13} />
                )}
                {t("host.refresh")}
              </button>
            </div>
          </div>
        )}

        {/* Missing VNC Tool Inline Banner */}
        {status?.missingTool && (
          <div className="host-install-banner">
            <div className="host-install-info">
              <AlertCircle size={16} />
              <div>
                <strong>
                  {t("host.missingTitle", { tool: status.missingTool })}
                </strong>
                <p>
                  {canInstallMissing
                    ? t("host.missingLinuxDesc", { tool: status.missingTool })
                    : t("host.missingWinDesc")}
                </p>
              </div>
            </div>
            {canInstallMissing && (
              <button
                type="button"
                className="primary small"
                onClick={() => {
                  setInstallTool(status.missingTool);
                  setInstallError("");
                  setSudoPassword("");
                }}
              >
                <Download size={14} />
                {t("host.installBtn", { tool: status.missingTool })}
              </button>
            )}
          </div>
        )}

        {/* macOS Manual Screen Sharing Instructions (Legacy VNC mode only) */}
        {macLegacyVnc && (
          <div className="host-macos-guide">
            <div className="host-macos-title">
              <Shield size={15} />
              <strong>{t("host.macGuideTitle")}</strong>
            </div>
            <ol>
              <li>{t("host.macStep1")}</li>
              <li>{t("host.macStep2")}</li>
              <li>
                {t("host.macStep3", { port: status?.port ?? 5900 })}
              </li>
            </ol>
          </div>
        )}

        {error && (
          <div className="error-box" role="alert">
            <AlertCircle size={16} />
            {error}
          </div>
        )}
      </section>

      <div className="host-grid">
        {/* Host Configuration Card */}
        <section className="host-card">
          <div className="host-card-header">
            <h3>{t("host.serviceConfigTitle")}</h3>
            <span className="muted small-text">
              {t("host.serviceConfigSub")}
            </span>
          </div>

          <fieldset disabled={running || saving || working}>
            <div className="form-grid">
              <Field
                label={t("host.protocolLabel")}
                hint={t("host.protocolHint")}
              >
                <select
                  value={protocol}
                  onChange={(e) =>
                    setProtocol(e.target.value === "vnc" ? "vnc" : "h264")
                  }
                >
                  <option value="h264">{t("host.protocolH264")}</option>
                  <option value="vnc">{t("host.protocolVnc")}</option>
                </select>
              </Field>
              <Field label={t("host.portLabel")} hint={t("host.portHint")}>
                <input
                  inputMode="numeric"
                  value={portText}
                  onChange={(e) =>
                    setPortText(e.target.value.replace(/[^\d]/g, ""))
                  }
                  placeholder="5900"
                />
              </Field>
            </div>

            {protocol === "vnc" && !isMac && (
              <Field
                label={t("host.serverPathLabel")}
                hint={t("host.serverPathHint")}
              >
                <div className="input-action">
                  <input
                    value={serverPath}
                    onChange={(e) => setServerPath(e.target.value)}
                    placeholder={t("host.serverPathPlaceholder")}
                  />
                  <button
                    type="button"
                    className="secondary small"
                    onClick={pickServerBinary}
                  >
                    <FolderOpen size={13} />
                    {t("app.browse")}
                  </button>
                </div>
              </Field>
            )}

            {!macLegacyVnc && (
              <>
                <label className="check-panel">
                  <input
                    type="checkbox"
                    checked={useFixedPassword}
                    onChange={(e) => setUseFixedPassword(e.target.checked)}
                  />
                  <div>
                    <strong>{t("host.useFixedPwTitle")}</strong>
                    <small>{t("host.useFixedPwDesc")}</small>
                  </div>
                </label>

                {useFixedPassword && (
                  <Field
                    label={t("host.fixedPwLabel")}
                    hint={
                      pwTruncatedWarn
                        ? t("editor.vncTruncatedHint")
                        : t("host.fixedPwHint")
                    }
                  >
                    <input
                      type="password"
                      value={fixedPassword}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val.length > 8) {
                          setPwTruncatedWarn(true);
                          setFixedPassword(val.slice(0, 8));
                        } else {
                          setPwTruncatedWarn(false);
                          setFixedPassword(val);
                        }
                      }}
                      autoComplete="new-password"
                      placeholder={
                        status?.fixedPasswordSaved
                          ? t("editor.savedPlaceholder")
                          : t("host.fixedPwPlaceholder")
                      }
                    />
                  </Field>
                )}
              </>
            )}
          </fieldset>

          <div className="host-card-footer">
            <span className="muted small-text">
              {running ? t("host.stopToEdit") : ""}
            </span>
            <button
              type="button"
              className="secondary"
              disabled={running || saving || !dirty}
              onClick={handleSaveClick}
            >
              {saving ? (
                <LoaderCircle className="spin" size={14} />
              ) : (
                <Check size={14} />
              )}
              {t("host.saveConfigBtn")}
            </button>
          </div>
        </section>

        {/* Share Connection Snippet Card */}
        <section className="host-card">
          <div className="host-card-header">
            <h3>{t("host.shareTitle")}</h3>
            <span className="muted small-text">{t("host.shareSub")}</span>
          </div>

          <div className="form-grid">
            <Field
              label={t("host.shareHostLabel")}
              hint={t("host.shareHostHint")}
            >
              <input
                value={shareHost}
                onChange={(e) => setShareHost(e.target.value)}
                placeholder={t("host.shareHostPlaceholder")}
                spellCheck={false}
              />
            </Field>
            <Field
              label={t("host.shareNameLabel")}
              hint={t("host.shareNameHint")}
            >
              <input
                value={shareName}
                onChange={(e) => setShareName(e.target.value)}
                placeholder={t("host.shareNamePlaceholder")}
              />
            </Field>
          </div>

          <div className="host-card-footer">
            <code className="host-share-preview">
              {shareHost.trim()
                ? `${shareHost.trim()}:${portValid ? parsedPort : status?.port ?? 5900}`
                : t("host.sharePortPreview", {
                    port: portValid ? parsedPort : status?.port ?? 5900,
                  })}
            </code>
            <button
              type="button"
              className="primary"
              onClick={copyShareConfig}
            >
              <Share2 size={14} />
              {t("host.copyShareBtn")}
            </button>
          </div>
        </section>
      </div>

      {/* Local sudo install modal */}
      {installTool && (
        <Modal
          title={t("host.installModalTitle", { tool: installTool })}
          sub={t("host.installModalSub")}
          onClose={() => !installing && setInstallTool(null)}
          onSubmit={submitLocalInstall}
        >
          <div className="modal-body">
            <Field label={t("host.sudoLabel")} hint={t("host.sudoHint")}>
              <input
                autoFocus
                type="password"
                value={sudoPassword}
                onChange={(e) => setSudoPassword(e.target.value)}
                autoComplete="off"
                placeholder={t("host.sudoPlaceholder")}
              />
            </Field>
            {installError && (
              <div className="error-box" role="alert">
                <AlertCircle size={16} />
                {installError}
              </div>
            )}
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={installing}
              onClick={() => setInstallTool(null)}
            >
              {t("app.cancel")}
            </button>
            <button type="submit" className="primary" disabled={installing}>
              {installing ? (
                <LoaderCircle className="spin" size={14} />
              ) : (
                <Download size={14} />
              )}
              {installing ? t("host.installingBtn") : t("host.startInstallBtn")}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
