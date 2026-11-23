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
import {
  Config,
  HostConfig,
  HostStatus,
  buildHostShareSnippet,
  defaultHostConfig,
} from "../model";
import { Field, Modal } from "./Modal";
import { errorMessage } from "./shared";

const INSTALLABLE_LINUX_TOOLS = new Set(["x11vnc", "wayvnc", "krfb"]);

function platformLabel(platform: string): string {
  const lower = platform.toLowerCase();
  if (lower.includes("win")) return "Windows";
  if (lower.includes("mac") || lower.includes("darwin")) return "macOS";
  if (lower.includes("linux")) return "Linux";
  return platform || "未知系统";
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
  const initialHost = config.host ?? defaultHostConfig();
  const [portText, setPortText] = useState(String(initialHost.port || 5900));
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
    setUseFixedPassword(h.useFixedPassword);
    setServerPath(h.serverPath);
  }, [config.host]);

  const parsedPort = portText === "" ? 0 : Number(portText);
  const portValid =
    Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536;

  const isMac = (status?.platform ?? "").toLowerCase().includes("mac");
  const running = !!status?.running;
  const canInstallMissing =
    !!status?.missingTool && INSTALLABLE_LINUX_TOOLS.has(status.missingTool);

  const dirty =
    parsedPort !== initialHost.port ||
    useFixedPassword !== initialHost.useFixedPassword ||
    serverPath.trim() !== initialHost.serverPath.trim() ||
    fixedPassword.length > 0;

  async function saveConfig(): Promise<boolean> {
    if (!portValid) {
      setError("端口必须为 1–65535 的整数");
      return false;
    }
    if (
      useFixedPassword &&
      !fixedPassword &&
      !status?.fixedPasswordSaved
    ) {
      setError("启用固定密码时请先输入 1–8 位 VNC 密码");
      return false;
    }
    setSaving(true);
    setError("");
    try {
      const nextHost: HostConfig = {
        port: parsedPort,
        useFixedPassword,
        serverPath: serverPath.trim(),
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
      notify("被控配置已保存");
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
        notify("已停止本机被控");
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
      setError("启用固定密码时请先输入 1–8 位 VNC 密码");
      return;
    }

    setWorking(true);
    try {
      const next = await call<HostStatus>("start_host");
      onStatus(next);
      notify("本机被控已开启");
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
      notify(next.running ? "屏幕共享运行中" : "未检测到屏幕共享服务");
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
      notify("已刷新随机密码");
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
      name: shareName,
    });
    await copyText(snippet, "已复制连接配置，可在其他 DeskLink 粘贴导入");
  }

  async function pickServerBinary() {
    if (!native) return;
    const picked = await open({ multiple: false, directory: false });
    if (picked) setServerPath(picked);
  }

  async function submitLocalInstall() {
    if (!installTool || installing) return;
    if (!sudoPassword) {
      setInstallError("请输入当前用户的系统登录密码（sudo）");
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
      notify(`已安装 ${installTool}`);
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
                <h2>{running ? "本机被控运行中" : "本机被控未开启"}</h2>
                <span className={`status ${running ? "green" : ""}`}>
                  <span />
                  {running ? `监听 :${status?.port ?? parsedPort}` : "已停止"}
                </span>
              </div>
              <p className="host-status-sub">
                {status ? (
                  <>
                    <span>{platformLabel(status.platform)}</span>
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
                  "正在检测本机环境…"
                )}
              </p>
            </div>
          </div>

          <div className="host-status-actions">
            {isMac ? (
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
                检测状态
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
                {running ? "停止被控" : "开启被控"}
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
              <span>本次随机访问密码</span>
            </div>
            <code className="host-password-code">{status.currentPassword}</code>
            <div className="host-password-actions">
              <button
                type="button"
                className="secondary small"
                onClick={() =>
                  copyText(status.currentPassword!, "已复制本次随机密码")
                }
              >
                <Copy size={13} />
                复制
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
                刷新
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
                <strong>未检测到 {status.missingTool}</strong>
                <p>
                  {canInstallMissing
                    ? `当前 Linux 桌面环境需要 ${status.missingTool} 才能提供被控服务。`
                    : "请安装 TigerVNC / TightVNC Server，或在下方手动指定服务端路径。"}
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
                一键安装 {status.missingTool}
              </button>
            )}
          </div>
        )}

        {/* macOS Manual Screen Sharing Instructions */}
        {isMac && (
          <div className="host-macos-guide">
            <div className="host-macos-title">
              <Shield size={15} />
              <strong>macOS 原生屏幕共享开启步骤</strong>
            </div>
            <ol>
              <li>
                打开「系统设置」→「通用」→「共享」，开启「屏幕共享」。
              </li>
              <li>
                点击右侧信息图标，进入「电脑设置」，勾选「VNC 观察者可以使用密码控制屏幕」并设置密码。
              </li>
              <li>
                完成后点击上方「检测状态」确认端口 <code>{status?.port ?? 5900}</code> 已就绪。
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
            <h3>服务配置</h3>
            <span className="muted small-text">
              默认每次启动生成 8 位随机密码
            </span>
          </div>

          <fieldset disabled={running || saving || working}>
            <div className="form-grid">
              <Field label="监听端口" hint="默认 5900，修改后需重新开启生效。">
                <input
                  inputMode="numeric"
                  value={portText}
                  onChange={(e) =>
                    setPortText(e.target.value.replace(/[^\d]/g, ""))
                  }
                  placeholder="5900"
                />
              </Field>
              {!isMac && (
                <Field
                  label="VNC Server 路径（可选）"
                  hint="留空自动检测内置或系统已安装的服务端。"
                >
                  <div className="input-action">
                    <input
                      value={serverPath}
                      onChange={(e) => setServerPath(e.target.value)}
                      placeholder="自动检测"
                    />
                    <button
                      type="button"
                      className="secondary small"
                      onClick={pickServerBinary}
                    >
                      <FolderOpen size={13} />
                      浏览
                    </button>
                  </div>
                </Field>
              )}
            </div>

            {!isMac && (
              <>
                <label className="check-panel">
                  <input
                    type="checkbox"
                    checked={useFixedPassword}
                    onChange={(e) => setUseFixedPassword(e.target.checked)}
                  />
                  <div>
                    <strong>使用固定密码</strong>
                    <small>
                      关闭时每次启动自动生成随机 8 位密码；开启后将使用存入系统凭据库的固定密码。
                    </small>
                  </div>
                </label>

                {useFixedPassword && (
                  <Field
                    label="固定 VNC 密码"
                    hint={
                      pwTruncatedWarn
                        ? "VNC 协议仅支持前 8 位 ASCII 字符，已自动截取。"
                        : "1–8 位 ASCII 字符，安全存储于系统凭据库。"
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
                          ? "已保存（留空保持不变）"
                          : "输入 1–8 位 ASCII 密码"
                      }
                    />
                  </Field>
                )}
              </>
            )}
          </fieldset>

          <div className="host-card-footer">
            <span className="muted small-text">
              {running ? "停止被控后可修改端口与密码模式" : ""}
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
              保存配置
            </button>
          </div>
        </section>

        {/* Share Connection Snippet Card */}
        <section className="host-card">
          <div className="host-card-header">
            <h3>快速分享连接配置</h3>
            <span className="muted small-text">
              复制配置片段，在另一台设备的 DeskLink 中「粘贴导入」
            </span>
          </div>

          <div className="form-grid">
            <Field
              label="本机地址（可选）"
              hint="填写局域网 IP 或虚拟组网 IP，留空则复制模板。"
            >
              <input
                value={shareHost}
                onChange={(e) => setShareHost(e.target.value)}
                placeholder="例如 192.168.1.10 或 100.x.y.z"
                spellCheck={false}
              />
            </Field>
            <Field label="显示名称（可选）" hint="导入后作为机器名称。">
              <input
                value={shareName}
                onChange={(e) => setShareName(e.target.value)}
                placeholder="例如：办公室台式机"
              />
            </Field>
          </div>

          <div className="host-card-footer">
            <code className="host-share-preview">
              {shareHost.trim()
                ? `${shareHost.trim()}:${portValid ? parsedPort : status?.port ?? 5900}`
                : `端口 :${portValid ? parsedPort : status?.port ?? 5900}`}
            </code>
            <button
              type="button"
              className="primary"
              onClick={copyShareConfig}
            >
              <Share2 size={14} />
              复制连接配置
            </button>
          </div>
        </section>
      </div>

      {/* Local sudo install modal */}
      {installTool && (
        <Modal
          title={`一键安装 ${installTool}`}
          sub="将通过本机包管理器（apt / dnf / pacman）自动安装。"
          onClose={() => !installing && setInstallTool(null)}
          onSubmit={submitLocalInstall}
        >
          <div className="modal-body">
            <Field
              label="本机登录密码（sudo）"
              hint="仅用于本次执行安装命令，不会被保存。"
            >
              <input
                autoFocus
                type="password"
                value={sudoPassword}
                onChange={(e) => setSudoPassword(e.target.value)}
                autoComplete="off"
                placeholder="输入当前用户密码"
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
              取消
            </button>
            <button type="submit" className="primary" disabled={installing}>
              {installing ? (
                <LoaderCircle className="spin" size={14} />
              ) : (
                <Download size={14} />
              )}
              {installing ? "安装中…" : "开始安装"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
