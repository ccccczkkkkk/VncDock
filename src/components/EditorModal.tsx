import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  KeyRound,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";
import { call, native } from "../api";
import {
  Config,
  Machine,
  isAdvancedValidationIssue,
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
  const [m, setM] = useState(machine);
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

  async function submit() {
    if (disabled || saving) return;
    const issue = validateMachine(m);
    if (issue) {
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
          },
          credentials:
            sshPassword || vncPassword
              ? {
                  sshPassword: sshPassword || null,
                  vncPassword: vncPassword || null,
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
      title={existing ? "编辑机器" : "添加机器"}
      onClose={onClose}
      onSubmit={submit}
      wide
    >
      <div className="modal-body">
        <fieldset disabled={disabled || saving}>
          {disabled && (
            <div className="info-box">连接进行中，请先断开后再修改配置。</div>
          )}
          <div className="form-grid">
            <Field label="名称">
              <input
                autoFocus
                value={m.name}
                onChange={(e) => update("name", e.target.value)}
                placeholder="例如：实验室工作站"
              />
            </Field>
            <Field label="分组">
              <input
                value={m.group}
                onChange={(e) => update("group", e.target.value)}
                placeholder="我的设备"
              />
            </Field>
            <Field label="远端系统">
              <select
                value={m.os}
                onChange={(e) => update("os", e.target.value)}
              >
                <option value="linux">Linux</option>
                <option value="windows">Windows</option>
                <option value="macos">macOS</option>
              </select>
            </Field>
            <Field label="连接方式">
              <select
                value={m.mode}
                onChange={(e) =>
                  update("mode", e.target.value as Machine["mode"])
                }
              >
                <option value="ssh">SSH 隧道 + VNC</option>
                <option value="direct">VNC 直连</option>
              </select>
            </Field>
          </div>

          <div className="section-heading">网络地址</div>
          <div className="form-grid">
            <Field label={m.mode === "ssh" ? "SSH 主机" : "VNC 主机"}>
              <input
                value={m.host}
                onChange={(e) => update("host", e.target.value)}
                placeholder="192.168.1.10"
                spellCheck={false}
              />
            </Field>
            <Field label={m.mode === "ssh" ? "SSH 端口" : "VNC 端口"}>
              <input
                inputMode="numeric"
                value={m.mode === "ssh" ? sshPortText : vncPortText}
                onChange={(e) =>
                  updatePort(
                    m.mode === "ssh" ? "sshPort" : "vncPort",
                    e.target.value,
                  )
                }
                placeholder={m.mode === "ssh" ? "22" : "5900"}
              />
            </Field>
          </div>

          {m.mode === "ssh" && (
            <>
              <div className="form-grid">
                <Field label="用户名">
                  <input
                    value={m.username}
                    onChange={(e) => update("username", e.target.value)}
                    autoComplete="off"
                  />
                </Field>
                <Field label="认证方式">
                  <select
                    value={m.auth}
                    onChange={(e) =>
                      update("auth", e.target.value as Machine["auth"])
                    }
                  >
                    <option value="password">密码</option>
                    <option value="key">私钥</option>
                  </select>
                </Field>
              </div>
              {m.auth === "key" && (
                <Field label="私钥文件">
                  <div className="input-action">
                    <input
                      value={m.keyPath}
                      onChange={(e) => update("keyPath", e.target.value)}
                      placeholder="选择私钥路径"
                    />
                    <button
                      type="button"
                      className="secondary small"
                      onClick={() => pick("keyPath")}
                    >
                      浏览
                    </button>
                  </div>
                </Field>
              )}
              <label className="check-panel">
                <input
                  type="checkbox"
                  checked={m.autoStart}
                  onChange={(e) => update("autoStart", e.target.checked)}
                />
                <div>
                  <strong>自动启动远端 x11vnc</strong>
                  <small>仅适用于已登录 X11 桌面的 Linux 主机</small>
                </div>
              </label>
            </>
          )}

          <div className="section-heading">登录凭据（存入系统凭据库）</div>
          <div className="form-grid">
            {m.mode === "ssh" && (
              <Field
                label={m.auth === "key" ? "私钥口令（可选）" : "SSH 密码"}
              >
                <input
                  type="password"
                  value={sshPassword}
                  onChange={(e) => setSshPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder={
                    savedCreds.sshSaved
                      ? "已保存（留空保持不变）"
                      : m.auth === "key"
                        ? "无口令可留空"
                        : "可选，保存后一键直连"
                  }
                />
              </Field>
            )}
            <Field
              label="VNC 密码（可选）"
              hint={
                vncTruncatedWarn
                  ? "VNC 协议仅支持前 8 位 ASCII 字符，已自动截取。"
                  : m.mode === "ssh" && m.autoStart
                    ? "自动启动模式下留空即可，连接时自动生成临时密码"
                    : "留空时在 Viewer 中手动输入"
              }
            >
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
                    ? "已保存（留空保持不变）"
                    : m.mode === "ssh" && m.autoStart
                      ? "可留空（自动生成）"
                      : "1–8 位 ASCII"
                }
              />
            </Field>
          </div>

          <Field label="备注">
            <input
              value={m.note}
              onChange={(e) => update("note", e.target.value)}
              placeholder="可选"
            />
          </Field>

          <button
            className="advanced-toggle"
            onClick={() => setAdvanced(!advanced)}
            type="button"
          >
            {advanced ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            高级选项
          </button>

          {advanced && (
            <div className="advanced-fields">
              {m.mode === "ssh" && (
                <div className="form-grid">
                  <Field label="远端 VNC 监听地址">
                    <input
                      value={m.vncHost}
                      onChange={(e) => update("vncHost", e.target.value)}
                    />
                  </Field>
                  <Field label="远端 VNC 端口">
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
                    <Field label="备用 DISPLAY">
                      <input
                        value={m.display}
                        onChange={(e) => update("display", e.target.value)}
                      />
                    </Field>
                    <Field label="备用 Xauthority">
                      <input
                        value={m.xauthority}
                        onChange={(e) => update("xauthority", e.target.value)}
                        placeholder="留空则自动检测"
                      />
                    </Field>
                  </div>
                  <Field label="远端 VNC 密码文件">
                    <input
                      value={m.remotePasswordFile}
                      onChange={(e) =>
                        update("remotePasswordFile", e.target.value)
                      }
                    />
                  </Field>
                </>
              )}
              <Field label="专用 Viewer 路径" hint="留空则使用全局设置。">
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
                    浏览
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
                        notify("已清除保存的密码");
                      } catch (e) {
                        setError(errorMessage(e));
                      }
                    }}
                  >
                    <KeyRound size={14} />
                    清除已保存密码
                  </button>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={async () => {
                      try {
                        onConfig(await call("forget_host", { id: m.id }));
                        notify("已重置主机指纹信任");
                      } catch (e) {
                        setError(errorMessage(e));
                      }
                    }}
                  >
                    <ShieldCheck size={14} />
                    重置主机信任
                  </button>
                </div>
              )}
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
          取消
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
          保存
        </button>
      </div>
    </Modal>
  );
}
