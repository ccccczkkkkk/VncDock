import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, LoaderCircle, ShieldCheck } from "lucide-react";
import { call, native } from "../api";
import { useI18n } from "../i18n";
import {
  Config,
  Machine,
  NativeStreamInfo,
  isNativeMode,
  isSshMode,
  usesEphemeralVnc,
} from "../model";
import { Field, Modal } from "./Modal";
import { CredentialState, errorMessage } from "./shared";

export function ConnectModal({
  machine: m,
  config,
  onConfig,
  onClose,
  onStart,
  onNativeStart,
}: {
  machine: Machine;
  config: Config;
  onConfig: (c: Config) => void;
  onClose: () => void;
  onStart: () => void;
  onNativeStart?: (info: NativeStreamInfo) => void;
}) {
  const { t } = useI18n();
  const [creds, setCreds] = useState<CredentialState>({
    sshSaved: false,
    vncSaved: false,
  });
  const [loaded, setLoaded] = useState(false);
  const [ssh, setSsh] = useState("");
  const [vnc, setVnc] = useState("");
  const [vncTruncatedWarn, setVncTruncatedWarn] = useState(false);
  const [remember, setRemember] = useState(true);
  const [useSaved, setUseSaved] = useState(true);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [fingerprint, setFingerprint] = useState("");

  const sshMode = isSshMode(m.mode);
  const nativeMode = isNativeMode(m.mode);
  const ephemeralVnc = usesEphemeralVnc(m);
  const trusted =
    !sshMode || !!config.knownHosts[`[${m.host}]:${m.sshPort}`];

  useEffect(() => {
    call<CredentialState>("credential_state", { id: m.id })
      .then(setCreds)
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setLoaded(true));
  }, [m.id]);

  async function launchSession() {
    const payload = {
      id: m.id,
      credentials: {
        sshPassword: ssh,
        vncPassword: ephemeralVnc ? "" : vnc,
        remember,
        useSaved,
      },
    };
    if (nativeMode) {
      const info = await call<NativeStreamInfo>("start_native_stream", payload);
      setSsh("");
      setVnc("");
      onNativeStart?.(info);
    } else {
      await call("connect_machine", payload);
      setSsh("");
      setVnc("");
      onStart();
    }
  }

  async function submit() {
    if (working) return;
    if (fingerprint) {
      setWorking(true);
      setError("");
      try {
        onConfig(await call("trust_host", { id: m.id, fingerprint }));
        setFingerprint("");
        const sshReady =
          !sshMode || m.auth === "key" || creds.sshSaved || !!ssh;
        const vncReady = ephemeralVnc || creds.vncSaved || !!vnc;
        if (sshReady && vncReady) {
          await launchSession();
        }
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setWorking(false);
      }
      return;
    }

    if (!native) {
      setError(t("connect.desktopOnly"));
      return;
    }
    if (!loaded) return;

    setWorking(true);
    setError("");
    try {
      if (!trusted) {
        setFingerprint(await call("probe_host", { id: m.id }));
        return;
      }
      await launchSession();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setWorking(false);
    }
  }

  return (
    <Modal
      title={
        fingerprint
          ? t("connect.titleFingerprint")
          : t("connect.titleConnect", { name: m.name })
      }
      sub={
        fingerprint
          ? `${m.host}:${m.sshPort}`
          : `${sshMode ? `${m.username}@` : ""}${m.host}`
      }
      onClose={() => {
        if (!working) onClose();
      }}
      onSubmit={submit}
    >
      <div className="modal-body">
        {fingerprint ? (
          <>
            <div className="trust-icon">
              <ShieldCheck size={24} />
            </div>
            <code className="fingerprint">{fingerprint}</code>
            <p className="muted small-text">{t("connect.fingerprintHint")}</p>
          </>
        ) : (
          <>
            {(creds.sshSaved || creds.vncSaved) && (
              <label className="check-panel saved">
                <input
                  type="checkbox"
                  checked={useSaved}
                  onChange={(e) => setUseSaved(e.target.checked)}
                />
                <div>
                  <strong>{t("connect.useSavedTitle")}</strong>
                  <small>
                    {[
                      creds.sshSaved ? "SSH" : "",
                      creds.vncSaved ? "VNC" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </div>
              </label>
            )}

            {sshMode && (
              <Field
                label={
                  m.auth === "key"
                    ? t("editor.keyPassphrase")
                    : t("editor.sshPassword")
                }
              >
                <input
                  autoFocus
                  type="password"
                  value={ssh}
                  onChange={(e) => setSsh(e.target.value)}
                  autoComplete="off"
                  placeholder={
                    creds.sshSaved && useSaved
                      ? t("connect.useSavedPlaceholder")
                      : m.auth === "key"
                        ? t("editor.keyPassphrasePlaceholder")
                        : t("connect.enterSshPlaceholder")
                  }
                />
              </Field>
            )}

            {!ephemeralVnc && (
              <Field
                label={t("connect.vncOptionalLabel")}
                hint={
                  vncTruncatedWarn
                    ? t("connect.vncTruncatedHint")
                    : t("connect.vncManualHint")
                }
              >
                <input
                  autoFocus={!sshMode}
                  type="password"
                  value={vnc}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.length > 8) {
                      setVncTruncatedWarn(true);
                      setVnc(val.slice(0, 8));
                    } else {
                      setVncTruncatedWarn(false);
                      setVnc(val);
                    }
                  }}
                  autoComplete="off"
                  placeholder={
                    creds.vncSaved && useSaved
                      ? t("connect.useSavedPwPlaceholder")
                      : t("editor.vncPasswordPlaceholder")
                  }
                />
              </Field>
            )}

            <label className="checkbox">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              {t("connect.remember")}
            </label>
          </>
        )}

        {error && (
          <div className="error-box" role="alert">
            <AlertCircle size={16} />
            {error}
          </div>
        )}
      </div>

      <div className="modal-actions">
        <button
          type="button"
          className="secondary"
          disabled={working}
          onClick={onClose}
        >
          {t("app.cancel")}
        </button>
        {fingerprint ? (
          <button type="submit" className="primary" disabled={working}>
            {working ? (
              <LoaderCircle className="spin" size={15} />
            ) : (
              <ShieldCheck size={15} />
            )}
            {t("connect.trustAndContinue")}
          </button>
        ) : (
          <button
            type="submit"
            className="primary"
            disabled={working || !loaded}
          >
            {working ? (
              <LoaderCircle className="spin" size={15} />
            ) : (
              <ArrowRight size={15} />
            )}
            {working
              ? t("connect.checking")
              : !trusted
                ? t("connect.verifyHost")
                : t("connect.submit")}
          </button>
        )}
      </div>
    </Modal>
  );
}
