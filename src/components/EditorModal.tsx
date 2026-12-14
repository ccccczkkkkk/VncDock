import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  KeyRound,
  LoaderCircle,
  Monitor,
  RotateCcw,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { call, native } from "../api";
import { useI18n } from "../i18n";
import {
  Config,
  DisplayOptions,
  DpiScaleMode,
  Machine,
  VncEncoding,
  defaultDisplayOptions,
  isAdvancedValidationIssue,
  isSshMode,
  normalizeDisplayOptions,
  usesEphemeralVnc,
  validateMachine,
} from "../model";
import { Field, Modal } from "./Modal";
import { CredentialState, errorMessage } from "./shared";

export function EditorModal({
  machine,
  existing,
  disabled,
  onClose,
  onSave,
  onConfig,
  notify,
}: {
  machine: Machine;
  existing: boolean;
  disabled: boolean;
  onClose: () => void;
  onSave: (c: Config) => void;
  onConfig: (c: Config) => void;
  notify: (s: string) => void;
}) {
  const { lang, t } = useI18n();
  const [m, setM] = useState<Machine>({
    ...machine,
    vncAuth: machine.vncAuth ?? "auto",
    displayOptions: normalizeDisplayOptions(machine.displayOptions),
  });
  const [tab, setTab] = useState<"basic" | "display">("basic");
  const [sshPortText, setSshPortText] = useState(String(machine.sshPort));
  const [vncPortText, setVncPortText] = useState(String(machine.vncPort));
  const [sshPassword, setSshPassword] = useState("");
  const [vncPassword, setVncPassword] = useState("");
  const [vncTruncatedWarn, setVncTruncatedWarn] = useState(false);
  const [savedCreds, setSavedCreds] = useState<CredentialState>({
    sshSaved: false,
    vncSaved: false,
  });
  const [advanced, setAdvanced] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!existing || !native) return;
    call<CredentialState>("credential_state", { id: machine.id })
      .then(setSavedCreds)
      .catch(() => {});
  }, [existing, machine.id]);

  const update = <K extends keyof Machine>(k: K, v: Machine[K]) =>
    setM((s) => ({ ...s, [k]: v }));

  const displayOpts = normalizeDisplayOptions(m.displayOptions);

  const updateDisplay = <K extends keyof DisplayOptions>(
    k: K,
    v: DisplayOptions[K],
  ) =>
    setM((s) => ({
      ...s,
      displayOptions: { ...normalizeDisplayOptions(s.displayOptions), [k]: v },
    }));

  const updatePort = (field: "sshPort" | "vncPort", raw: string) => {
    const cleaned = raw.replace(/[^\d]/g, "");
    if (field === "sshPort") setSshPortText(cleaned);
    else setVncPortText(cleaned);
    update(field, cleaned === "" ? 0 : Number(cleaned));
  };

  async function pick(k: "keyPath" | "viewerPath") {
    if (!native) return;
    const p = await open({ multiple: false, directory: false });
    if (p) update(k, p);
  }

  const ephemeralVnc = usesEphemeralVnc(m);
  const sshMode = isSshMode(m.mode);

  async function clearOne(kind: "ssh" | "vnc") {
    try {
      await call("forget_credential", { id: m.id, kind });
      setSavedCreds((prev) => ({
        ...prev,
        [kind === "ssh" ? "sshSaved" : "vncSaved"]: false,
      }));
      if (kind === "ssh") setSshPassword("");
      else setVncPassword("");
      notify(kind === "ssh" ? t("editor.clearedSsh") : t("editor.clearedVnc"));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function submit() {
    if (disabled || saving) return;
    const issue = validateMachine(m, lang);
    if (issue) {
      setTab("basic");
      if (isAdvancedValidationIssue(m)) setAdvanced(true);
      setError(issue);
      return;
    }
    setSaving(true);
    setError("");
    try {
      onSave(
        await call("save_machine", {
          machine: {
            ...m,
            name: m.name.trim(),
            host: m.host.trim(),
            username: m.username.trim(),
            group: m.group.trim(),
            vncHost: m.vncHost.trim() || "127.0.0.1",
            displayOptions: normalizeDisplayOptions(m.displayOptions),
          },
          credentials:
            sshPassword || (!ephemeralVnc && vncPassword)
              ? {
                  sshPassword: sshPassword || null,
                  vncPassword: !ephemeralVnc && vncPassword ? vncPassword : null,
                }
              : null,
        }),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={existing ? t("editor.titleEdit") : t("editor.titleAdd")}
      onClose={onClose}
      onSubmit={submit}
      wide
    >
      <div className="modal-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "basic"}
          className={`modal-tab ${tab === "basic" ? "active" : ""}`}
          onClick={() => setTab("basic")}
        >
          <Settings2 size={14} />
          {t("editor.tabBasic")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "display"}
          className={`modal-tab ${tab === "display" ? "active" : ""}`}
          onClick={() => setTab("display")}
        >
          <Monitor size={14} />
          {t("editor.tabDisplay")}
        </button>
      </div>

      <div className="modal-body">
        <fieldset disabled={disabled || saving}>
          {disabled && (
            <div className="info-box">{t("editor.busyNotice")}</div>
          )}
          {tab === "basic" ? (
            <>
          <div className="form-grid">
            <Field label={t("editor.name")}>
              <input
                autoFocus
                value={m.name}
                onChange={(e) => update("name", e.target.value)}
                placeholder={t("editor.namePlaceholder")}
              />
            </Field>
            <Field label={t("editor.group")}>
              <input
                value={m.group}
                onChange={(e) => update("group", e.target.value)}
                placeholder={t("app.defaultGroup")}
              />
            </Field>
            <Field label={t("editor.os")}>
              <select
                value={m.os}
                onChange={(e) => update("os", e.target.value)}
              >
                <option value="linux">Linux</option>
                <option value="windows">Windows</option>
                <option value="macos">macOS</option>
              </select>
            </Field>
            <Field label={t("editor.mode")}>
              <select
                value={m.mode}
                onChange={(e) =>
                  update("mode", e.target.value as Machine["mode"])
                }
              >
                <option value="ssh">{t("editor.modeSsh")}</option>
                <option value="direct">{t("editor.modeDirect")}</option>
                <option value="native">{t("editor.modeNative")}</option>
                <option value="ssh-native">{t("editor.modeSshNative")}</option>
              </select>
            </Field>
          </div>

          <div className="section-heading">{t("editor.networkSection")}</div>
          <div className="form-grid">
            <Field
              label={sshMode ? t("editor.sshHost") : t("editor.vncHost")}
            >
              <input
                value={m.host}
                onChange={(e) => update("host", e.target.value)}
                placeholder="192.168.1.10"
                spellCheck={false}
              />
            </Field>
            <Field
              label={sshMode ? t("editor.sshPort") : t("editor.vncPort")}
            >
              <input
                inputMode="numeric"
                value={sshMode ? sshPortText : vncPortText}
                onChange={(e) =>
                  updatePort(
                    sshMode ? "sshPort" : "vncPort",
                    e.target.value,
                  )
                }
                placeholder={sshMode ? "22" : "5900"}
              />
            </Field>
          </div>

          {sshMode && (
            <>
              <div className="form-grid">
                <Field label={t("editor.username")}>
                  <input
                    value={m.username}
                    onChange={(e) => update("username", e.target.value)}
                    autoComplete="off"
                  />
                </Field>
                <Field label={t("editor.auth")}>
                  <select
                    value={m.auth}
                    onChange={(e) =>
                      update("auth", e.target.value as Machine["auth"])
                    }
                  >
                    <option value="password">{t("editor.authPassword")}</option>
                    <option value="key">{t("editor.authKey")}</option>
                  </select>
                </Field>
              </div>
              {m.auth === "key" && (
                <Field label={t("editor.keyPath")}>
                  <div className="input-action">
                    <input
                      value={m.keyPath}
                      onChange={(e) => update("keyPath", e.target.value)}
                      placeholder={t("editor.keyPathPlaceholder")}
                    />
                    <button
                      type="button"
                      className="secondary small"
                      onClick={() => pick("keyPath")}
                    >
                      {t("app.browse")}
                    </button>
                  </div>
                </Field>
              )}
              {m.mode === "ssh" && (
                <label className="check-panel">
                  <input
                    type="checkbox"
                    checked={m.autoStart}
                    onChange={(e) => update("autoStart", e.target.checked)}
                  />
                  <div>
                    <strong>{t("editor.autoStartTitle")}</strong>
                    <small>{t("editor.autoStartDesc")}</small>
                  </div>
                </label>
              )}
            </>
          )}

          <label className="check-panel">
            <input
              type="checkbox"
              checked={!!m.forceTcp}
              onChange={(e) => update("forceTcp", e.target.checked)}
            />
            <div>
              <strong>{t("editor.forceTcpTitle")}</strong>
              <small>{t("editor.forceTcpDesc")}</small>
            </div>
          </label>

          <div className="section-heading">{t("editor.credsSection")}</div>
          {m.mode === "ssh" && m.autoStart && (
            <Field label={t("editor.vncAuthLabel")}>
              <div className="segmented">
                <button
                  type="button"
                  className={m.vncAuth === "auto" ? "active" : ""}
                  onClick={() => update("vncAuth", "auto")}
                >
                  {t("editor.vncAuthAuto")}
                </button>
                <button
                  type="button"
                  className={m.vncAuth === "password" ? "active" : ""}
                  onClick={() => update("vncAuth", "password")}
                >
                  {t("editor.vncAuthFixed")}
                </button>
              </div>
            </Field>
          )}
          <div className="form-grid">
            {sshMode && (
              <Field
                label={
                  m.auth === "key"
                    ? t("editor.keyPassphrase")
                    : t("editor.sshPassword")
                }
              >
                <div className="input-action">
                  <input
                    type="password"
                    value={sshPassword}
                    onChange={(e) => setSshPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder={
                      savedCreds.sshSaved
                        ? t("editor.savedPlaceholder")
                        : m.auth === "key"
                          ? t("editor.keyPassphrasePlaceholder")
                          : t("editor.sshPasswordPlaceholder")
                    }
                  />
                  {savedCreds.sshSaved && (
                    <button
                      type="button"
                      className="secondary small"
                      onClick={() => clearOne("ssh")}
                    >
                      {t("app.clear")}
                    </button>
                  )}
                </div>
              </Field>
            )}
            {!ephemeralVnc && (
              <Field
                label={t("editor.vncPassword")}
                hint={
                  vncTruncatedWarn
                    ? t("editor.vncTruncatedHint")
                    : t("editor.vncEmptyHint")
                }
              >
                <div className="input-action">
                  <input
                    type="password"
                    value={vncPassword}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.length > 8) {
                        setVncTruncatedWarn(true);
                        setVncPassword(val.slice(0, 8));
                      } else {
                        setVncTruncatedWarn(false);
                        setVncPassword(val);
                      }
                    }}
                    autoComplete="new-password"
                    placeholder={
                      savedCreds.vncSaved
                        ? t("editor.savedPlaceholder")
                        : t("editor.vncPasswordPlaceholder")
                    }
                  />
                  {savedCreds.vncSaved && (
                    <button
                      type="button"
                      className="secondary small"
                      onClick={() => clearOne("vnc")}
                    >
                      {t("app.clear")}
                    </button>
                  )}
                </div>
              </Field>
            )}
          </div>

          <Field label={t("editor.note")}>
            <input
              value={m.note}
              onChange={(e) => update("note", e.target.value)}
              placeholder={t("editor.optional")}
            />
          </Field>

          <button
            className="advanced-toggle"
            onClick={() => setAdvanced(!advanced)}
            type="button"
          >
            {advanced ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            {t("editor.advanced")}
          </button>

          {advanced && (
            <div className="advanced-fields">
              {sshMode && (
                <div className="form-grid">
                  <Field label={t("editor.remoteVncHost")}>
                    <input
                      value={m.vncHost}
                      onChange={(e) => update("vncHost", e.target.value)}
                    />
                  </Field>
                  <Field label={t("editor.remoteVncPort")}>
                    <input
                      inputMode="numeric"
                      value={vncPortText}
                      onChange={(e) => updatePort("vncPort", e.target.value)}
                    />
                  </Field>
                </div>
              )}
              {m.mode === "ssh" && m.autoStart && (
                <>
                  <div className="form-grid">
                    <Field label={t("editor.fallbackDisplay")}>
                      <input
                        value={m.display}
                        onChange={(e) => update("display", e.target.value)}
                      />
                    </Field>
                    <Field label={t("editor.fallbackXauth")}>
                      <input
                        value={m.xauthority}
                        onChange={(e) => update("xauthority", e.target.value)}
                        placeholder={t("editor.autoDetectPlaceholder")}
                      />
                    </Field>
                  </div>
                  <Field label={t("editor.remotePasswordFile")}>
                    <input
                      value={m.remotePasswordFile}
                      onChange={(e) =>
                        update("remotePasswordFile", e.target.value)
                      }
                    />
                  </Field>
                </>
              )}
              <Field
                label={t("editor.customViewer")}
                hint={t("editor.customViewerHint")}
              >
                <div className="input-action">
                  <input
                    value={m.viewerPath}
                    onChange={(e) => update("viewerPath", e.target.value)}
                  />
                  <button
                    type="button"
                    className="secondary small"
                    onClick={() => pick("viewerPath")}
                  >
                    {t("app.browse")}
                  </button>
                </div>
              </Field>
              {existing && (
                <div className="credential-actions">
                  <button
                    type="button"
                    className="text-btn"
                    onClick={async () => {
                      try {
                        await call("forget_credentials", { id: m.id });
                        notify(t("editor.clearAllCredsDone"));
                      } catch (e) {
                        setError(errorMessage(e));
                      }
                    }}
                  >
                    <KeyRound size={14} />
                    {t("editor.clearAllCreds")}
                  </button>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={async () => {
                      try {
                        onConfig(await call("forget_host", { id: m.id }));
                        notify(t("editor.resetHostTrustDone"));
                      } catch (e) {
                        setError(errorMessage(e));
                      }
                    }}
                  >
                    <ShieldCheck size={14} />
                    {t("editor.resetHostTrust")}
                  </button>
                </div>
              )}
            </div>
          )}
            </>
          ) : (
            <div className="display-settings">
              <div className="form-grid">
                <Field
                  label={t("editor.displayDpiLabel")}
                  hint={t("editor.displayDpiHint")}
                >
                  <select
                    value={displayOpts.dpiScaleMode}
                    onChange={(e) =>
                      updateDisplay(
                        "dpiScaleMode",
                        e.target.value as DpiScaleMode,
                      )
                    }
                  >
                    <option value="native">{t("editor.displayDpiNative")}</option>
                    <option value="system">{t("editor.displayDpiSystem")}</option>
                  </select>
                </Field>

                <Field label={t("editor.displayEncodingLabel")}>
                  <select
                    value={displayOpts.encoding}
                    onChange={(e) =>
                      updateDisplay("encoding", e.target.value as VncEncoding)
                    }
                  >
                    <option value="auto">
                      {t("editor.displayEncodingAuto")}
                    </option>
                    <option value="tight">Tight</option>
                    <option value="zrle">ZRLE</option>
                    <option value="hextile">Hextile</option>
                    <option value="raw">Raw</option>
                  </select>
                </Field>
              </div>

              <div
                className={`form-grid ${displayOpts.encoding === "auto" ? "range-muted" : ""}`}
              >
                <Field label={t("editor.displayCompressLabel")}>
                  <div className="range-row">
                    <input
                      type="range"
                      min={0}
                      max={9}
                      step={1}
                      disabled={displayOpts.encoding === "auto"}
                      value={displayOpts.compressLevel}
                      onChange={(e) =>
                        updateDisplay("compressLevel", Number(e.target.value))
                      }
                    />
                    <span className="range-value">
                      {displayOpts.compressLevel}
                    </span>
                  </div>
                </Field>

                <Field label={t("editor.displayQualityLabel")}>
                  <div className="range-row">
                    <input
                      type="range"
                      min={0}
                      max={9}
                      step={1}
                      disabled={displayOpts.encoding === "auto"}
                      value={displayOpts.qualityLevel}
                      onChange={(e) =>
                        updateDisplay("qualityLevel", Number(e.target.value))
                      }
                    />
                    <span className="range-value">
                      {displayOpts.qualityLevel}
                    </span>
                  </div>
                </Field>
              </div>

              {displayOpts.encoding === "auto" && (
                <div className="info-box">
                  {t("editor.displayEncodingAutoHint")}
                </div>
              )}

              <label className="check-panel">
                <input
                  type="checkbox"
                  checked={displayOpts.remoteResize}
                  onChange={(e) =>
                    updateDisplay("remoteResize", e.target.checked)
                  }
                />
                <div>
                  <strong>{t("editor.displayRemoteResizeTitle")}</strong>
                  <small>{t("editor.displayRemoteResizeDesc")}</small>
                </div>
              </label>

              <label className="check-panel">
                <input
                  type="checkbox"
                  checked={displayOpts.viewOnly}
                  onChange={(e) => updateDisplay("viewOnly", e.target.checked)}
                />
                <div>
                  <strong>{t("editor.displayViewOnlyTitle")}</strong>
                  <small>{t("editor.displayViewOnlyDesc")}</small>
                </div>
              </label>

              <label className="check-panel">
                <input
                  type="checkbox"
                  checked={displayOpts.fullScreen}
                  onChange={(e) =>
                    updateDisplay("fullScreen", e.target.checked)
                  }
                />
                <div>
                  <strong>{t("editor.displayFullScreenTitle")}</strong>
                  <small>{t("editor.displayFullScreenDesc")}</small>
                </div>
              </label>

              <div className="display-reset-row">
                <button
                  type="button"
                  className="text-btn"
                  onClick={() =>
                    update("displayOptions", defaultDisplayOptions())
                  }
                >
                  <RotateCcw size={13} />
                  {t("editor.displayReset")}
                </button>
              </div>
            </div>
          )}
        </fieldset>

        {error && (
          <div className="error-box" role="alert">
            <AlertCircle size={16} />
            {error}
          </div>
        )}
      </div>

      <div className="modal-actions">
        <button type="button" className="secondary" onClick={onClose}>
          {t("app.cancel")}
        </button>
        <button
          type="submit"
          className="primary"
          disabled={disabled || saving}
        >
          {saving ? (
            <LoaderCircle className="spin" size={15} />
          ) : (
            <Check size={15} />
          )}
          {t("app.save")}
        </button>
      </div>
    </Modal>
  );
}
