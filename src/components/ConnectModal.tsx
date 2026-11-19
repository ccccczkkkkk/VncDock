import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, LoaderCircle, ShieldCheck } from "lucide-react";
import { call, native } from "../api";
import { Config, Machine, usesEphemeralVnc } from "../model";
import { Field, Modal } from "./Modal";
import { CredentialState, errorMessage } from "./shared";

export function ConnectModal({
  machine: m,
  config,
  onConfig,
  onClose,
  onStart,
}: {
  machine: Machine;
  config: Config;
  onConfig: (c: Config) => void;
  onClose: () => void;
  onStart: () => void;
}) {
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

  const ephemeralVnc = usesEphemeralVnc(m);
  const trusted =
    m.mode === "direct" || !!config.knownHosts[`[${m.host}]:${m.sshPort}`];

  useEffect(() => {
    call<CredentialState>("credential_state", { id: m.id })
      .then(setCreds)
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setLoaded(true));
  }, [m.id]);

  async function submit() {
    if (working) return;
    if (fingerprint) {
      setWorking(true);
      setError("");
      try {
        onConfig(await call("trust_host", { id: m.id, fingerprint }));
        setFingerprint("");
        const sshReady =
          m.mode === "direct" || m.auth === "key" || creds.sshSaved || !!ssh;
        const vncReady = ephemeralVnc || creds.vncSaved || !!vnc;
        if (sshReady && vncReady) {
          await call("connect_machine", {
            id: m.id,
            credentials: {
              sshPassword: ssh,
              vncPassword: ephemeralVnc ? "" : vnc,
              remember,
              useSaved,
            },
          });
          setSsh("");
          setVnc("");
          onStart();
        }
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setWorking(false);
      }
      return;
    }

    if (!native) {
      setError("请在桌面应用中发起连接");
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
      await call("connect_machine", {
        id: m.id,
        credentials: {
          sshPassword: ssh,
          vncPassword: ephemeralVnc ? "" : vnc,
          remember,
          useSaved,
        },
      });
      setSsh("");
      setVnc("");
      onStart();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setWorking(false);
    }
  }

  return (
    <Modal
      title={fingerprint ? "确认 SSH 主机指纹" : `连接 ${m.name}`}
      sub={
        fingerprint
          ? `${m.host}:${m.sshPort}`
          : `${m.mode === "ssh" ? `${m.username}@` : ""}${m.host}`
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
            <p className="muted small-text">
              核对无误后保存。若日后指纹变化，连接将被自动阻止。
            </p>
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
                  <strong>使用已保存凭据</strong>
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

            {m.mode === "ssh" && (
              <Field label={m.auth === "key" ? "私钥口令（可选）" : "SSH 密码"}>
                <input
                  autoFocus
                  type="password"
                  value={ssh}
                  onChange={(e) => setSsh(e.target.value)}
                  autoComplete="off"
                  placeholder={
                    creds.sshSaved && useSaved
                      ? "留空使用已保存凭据"
                      : m.auth === "key"
                        ? "无口令可留空"
                        : "输入 SSH 密码"
                  }
                />
              </Field>
            )}

            {!ephemeralVnc && (
              <Field
                label="VNC 密码（可选）"
                hint={
                  vncTruncatedWarn
                    ? "VNC 协议仅支持前 8 位 ASCII 字符，已自动截取前 8 位。"
                    : "留空时将在 Viewer 中手动输入。"
                }
              >
                <input
                  autoFocus={m.mode === "direct"}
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
                      ? "留空使用已保存密码"
                      : "1–8 位 ASCII"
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
              记住本次输入的密码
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
          取消
        </button>
        {fingerprint ? (
          <button type="submit" className="primary" disabled={working}>
            {working ? (
              <LoaderCircle className="spin" size={15} />
            ) : (
              <ShieldCheck size={15} />
            )}
            信任并继续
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
            {working ? "检查中…" : !trusted ? "验证主机" : "连接"}
          </button>
        )}
      </div>
    </Modal>
  );
}
