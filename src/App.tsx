import { useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Cast,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  ClipboardPaste,
  Clock3,
  Download,
  Folder,
  LayoutGrid,
  Link2,
  LoaderCircle,
  Monitor,
  Plus,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { call, native } from "./api";
import {
  Config,
  HostStatus,
  Machine,
  Session,
  filterMachines,
  newMachine,
  parseMachineSnippet,
  usesEphemeralVnc,
} from "./model";
import { ActivityView } from "./components/ActivityView";
import { ConnectModal } from "./components/ConnectModal";
import { EditorModal } from "./components/EditorModal";
import { HostView } from "./components/HostView";
import { MachineCard } from "./components/MachineCard";
import { Field, Modal } from "./components/Modal";
import { SettingsModal } from "./components/SettingsModal";
import { CredentialState, Log, busy, errorMessage } from "./components/shared";

export default function App() {
  const [config, setConfig] = useState<Config | null>(null);
  const [hostStatus, setHostStatus] = useState<HostStatus | null>(null);
  const [sessions, setSessions] = useState<Record<string, Session>>({});
  const [logs, setLogs] = useState<Log[]>([]);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [view, setView] = useState<"machines" | "host" | "activity">("machines");
  const [editor, setEditor] = useState<Machine | null>(null);
  const [settings, setSettings] = useState(false);
  const [help, setHelp] = useState(false);
  const [connect, setConnect] = useState<Machine | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteError, setPasteError] = useState("");
  const [remoteInstall, setRemoteInstall] = useState<{
    machine: Machine;
    tool: string;
    sshSaved: boolean;
  } | null>(null);
  const [remoteInstallPw, setRemoteInstallPw] = useState("");
  const [remoteInstalling, setRemoteInstalling] = useState(false);
  const [remoteInstallError, setRemoteInstallError] = useState("");
  const [toast, setToast] = useState("");
  const [fatal, setFatal] = useState("");
  const [menu, setMenu] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Machine | null>(null);
  const [quit, setQuit] = useState(false);
  const [quitting, setQuitting] = useState(false);

  const logSeq = useRef(0);
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;

  function notify(s: string) {
    setToast(s);
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let disposed = false;
    const off: (() => void)[] = [];
    const add = (f: () => void) => {
      if (disposed) f();
      else off.push(f);
    };

    call<Config>("load_config")
      .then((c) => {
        if (!disposed) setConfig(c);
      })
      .catch((e) => setFatal(errorMessage(e)));

    call<Session[]>("get_sessions")
      .then((s) => {
        if (!disposed) setSessions(Object.fromEntries(s.map((x) => [x.id, x])));
      })
      .catch(() => {});

    call<Log[]>("get_logs")
      .then((s) => {
        if (!disposed) {
          setLogs(s.map((item) => ({ ...item, seq: ++logSeq.current })));
        }
      })
      .catch(() => {});

    call<HostStatus>("get_host_status")
      .then((st) => {
        if (!disposed) setHostStatus(st);
      })
      .catch(() => {});

    if (native) {
      listen<Session>("session", (e) =>
        setSessions((s) => ({ ...s, [e.payload.id]: e.payload })),
      ).then(add);
      listen<Log>("connection-log", (e) =>
        setLogs((l) => [
          ...l.slice(-299),
          { ...e.payload, seq: ++logSeq.current },
        ]),
      ).then(add);
      listen<HostStatus>("host-status", (e) => {
        if (!disposed) setHostStatus(e.payload);
      }).then(add);
    }

    return () => {
      disposed = true;
      off.forEach((f) => f());
    };
  }, []);

  useEffect(() => {
    if (!native) return;
    let disposed = false;
    let off: (() => void) | undefined;
    getCurrentWindow()
      .onCloseRequested(async (e) => {
        if (Object.values(sessionsRef.current).some(busy)) {
          e.preventDefault();
          setQuit(true);
        }
      })
      .then((f) => {
        if (disposed) f();
        else off = f;
      });
    return () => {
      disposed = true;
      off?.();
    };
  }, []);

  const groups = useMemo(
    () => [
      ...new Set(config?.machines.map((m) => m.group).filter(Boolean) ?? []),
    ],
    [config],
  );

  const filtered = useMemo(
    () => filterMachines(config?.machines ?? [], query, group),
    [config, query, group],
  );

  const activeCount = Object.values(sessions).filter(busy).length;

  async function disconnect(id: string) {
    try {
      await call("disconnect_machine", { id });
    } catch (e) {
      notify(errorMessage(e));
    }
  }

  async function startConnection(m: Machine) {
    if (
      !native ||
      (m.mode === "ssh" && !config?.knownHosts[`[${m.host}]:${m.sshPort}`])
    ) {
      setConnect(m);
      return;
    }

    try {
      const saved = await call<CredentialState>("credential_state", {
        id: m.id,
      });
      const sshReady =
        m.mode === "direct" || m.auth === "key" || saved.sshSaved;
      const vncReady = usesEphemeralVnc(m) || saved.vncSaved;
      if (sshReady && vncReady) {
        await call("connect_machine", {
          id: m.id,
          credentials: {
            sshPassword: "",
            vncPassword: "",
            remember: false,
            useSaved: true,
          },
        });
        setSessions((s) =>
          busy(s[m.id])
            ? s
            : {
                ...s,
                [m.id]: {
                  id: m.id,
                  phase: "connecting",
                  detail: "正在连接…",
                  startedAt: Date.now(),
                },
              },
        );
      } else {
        setConnect(m);
      }
    } catch (e) {
      notify(errorMessage(e));
      setConnect(m);
    }
  }

  async function exportConfig() {
    try {
      if (!native) throw Error("请在桌面应用中导出");
      const path = await save({
        defaultPath: "desklink-machines.json",
        filters: [{ name: "JSON 配置", extensions: ["json"] }],
      });
      if (path) {
        await call("export_config", { path });
        notify("已导出配置");
      }
    } catch (e) {
      notify(errorMessage(e));
    }
  }

  async function importConfig() {
    try {
      if (!native) throw Error("请在桌面应用中导入");
      const path = await open({
        filters: [{ name: "JSON 配置", extensions: ["json"] }],
        multiple: false,
      });
      if (path) {
        setConfig(await call("import_config", { path }));
        notify("已导入配置");
      }
    } catch (e) {
      notify(errorMessage(e));
    }
  }

  async function copyHost(m: Machine) {
    const port = m.mode === "ssh" ? m.sshPort : m.vncPort;
    const text = `${m.host}:${port}`;
    try {
      await navigator.clipboard.writeText(text);
      notify(`已复制 ${text}`);
    } catch {
      notify(text);
    }
  }

  async function openPasteImport() {
    try {
      const clip = await navigator.clipboard.readText();
      const parsed = parseMachineSnippet(clip);
      if (parsed) {
        setEditor({ ...parsed, group: group || parsed.group });
        notify("已从剪贴板解析配置，请核对后保存");
        return;
      }
    } catch {
      // Clipboard read unavailable or denied; fall back to paste dialog
    }
    setPasteText("");
    setPasteError("");
    setPasteOpen(true);
  }

  function submitPasteImport() {
    const parsed = parseMachineSnippet(pasteText);
    if (!parsed) {
      setPasteError("无法识别的格式，请粘贴 DeskLink 连接配置、desklink:// 链接或 IP:端口");
      return;
    }
    setPasteOpen(false);
    setPasteText("");
    setPasteError("");
    setEditor({ ...parsed, group: group || parsed.group });
    notify("已解析配置，请核对后保存");
  }

  async function openRemoteInstall(m: Machine, tool: string) {
    let sshSaved = false;
    if (native) {
      try {
        const saved = await call<CredentialState>("credential_state", {
          id: m.id,
        });
        sshSaved = saved.sshSaved;
      } catch {
        sshSaved = false;
      }
    }
    setRemoteInstall({ machine: m, tool, sshSaved });
    setRemoteInstallPw("");
    setRemoteInstallError("");
  }

  async function submitRemoteInstall() {
    if (!remoteInstall || remoteInstalling) return;
    if (!remoteInstallPw && !remoteInstall.sshSaved) {
      setRemoteInstallError("请输入远端 SSH / sudo 登录密码");
      return;
    }
    setRemoteInstalling(true);
    setRemoteInstallError("");
    try {
      const { machine, tool } = remoteInstall;
      await call<string>("install_remote_vnc", {
        id: machine.id,
        sshPassword: remoteInstallPw || null,
        tool,
      });
      setRemoteInstall(null);
      setRemoteInstallPw("");
      setSessions((prev) =>
        prev[machine.id]?.phase === "error"
          ? {
              ...prev,
              [machine.id]: { ...prev[machine.id], phase: "idle", detail: "" },
            }
          : prev,
      );
      notify(`远端已安装 ${tool}，正在重新连接…`);
      await startConnection(machine);
    } catch (e) {
      setRemoteInstallError(errorMessage(e));
    } finally {
      setRemoteInstalling(false);
    }
  }

  async function confirmQuit() {
    setQuitting(true);
    try {
      await Promise.all(
        Object.values(sessionsRef.current)
          .filter(busy)
          .map((s) => call("disconnect_machine", { id: s.id })),
      );
      const deadline = Date.now() + 2000;
      while (
        Date.now() < deadline &&
        Object.values(sessionsRef.current).some(busy)
      ) {
        await new Promise((r) => setTimeout(r, 80));
      }
    } finally {
      await getCurrentWindow().destroy();
    }
  }

  if (fatal) {
    return (
      <div className="fatal">
        <AlertCircle />
        <h2>无法读取本地配置</h2>
        <p>{fatal}</p>
        <button
          type="button"
          className="primary"
          onClick={() => location.reload()}
        >
          重试
        </button>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="loading">
        <LoaderCircle className="spin" size={18} />
        <span>正在启动…</span>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <Link2 size={19} />
          </span>
          <span className="brand-name">DeskLink</span>
        </div>

        <nav className="nav-section">
          <button
            type="button"
            className={`nav-item ${view === "machines" && !group ? "selected" : ""}`}
            onClick={() => {
              setView("machines");
              setGroup("");
            }}
          >
            <LayoutGrid size={16} />
            <span>全部机器</span>
            <span className="count">{config.machines.length}</span>
          </button>
          <button
            type="button"
            className={`nav-item ${view === "host" ? "selected" : ""}`}
            onClick={() => setView("host")}
          >
            <Cast size={16} />
            <span>本机被控</span>
            {hostStatus?.running && <i className="live-dot" />}
          </button>
          <button
            type="button"
            className={`nav-item ${view === "activity" ? "selected" : ""}`}
            onClick={() => setView("activity")}
          >
            <Clock3 size={16} />
            <span>连接记录</span>
            {activeCount > 0 && <i className="live-dot" />}
          </button>
        </nav>

        <div className="nav-label group-label">
          <span>分组</span>
          <button
            type="button"
            className="tiny"
            aria-label="添加机器"
            onClick={() => setEditor(newMachine())}
          >
            <Plus size={14} />
          </button>
        </div>

        <div className="group-list">
          {groups.map((g) => (
            <button
              type="button"
              key={g}
              className={`nav-item ${group === g && view === "machines" ? "selected" : ""}`}
              onClick={() => {
                setGroup(g);
                setView("machines");
              }}
            >
              <Folder size={15} />
              <span className="nav-text">{g}</span>
              <span className="group-count">
                {config.machines.filter((m) => m.group === g).length}
              </span>
            </button>
          ))}
        </div>

        <div className="sidebar-bottom">
          <button
            type="button"
            className="nav-item"
            onClick={() => setSettings(true)}
          >
            <Settings2 size={16} />
            <span>设置</span>
          </button>
          <button
            type="button"
            className="nav-item"
            onClick={() => setHelp(true)}
          >
            <CircleHelp size={16} />
            <span>使用说明</span>
          </button>
        </div>
      </aside>

      <main>
        <header className="topbar">
          <div className="breadcrumb">
            <span>DeskLink</span>
            <ChevronRight size={13} />
            <strong>
              {view === "activity"
                ? "连接记录"
                : view === "host"
                  ? "本机被控"
                  : group || "全部机器"}
            </strong>
          </div>
          <div className="topbar-right">
            {activeCount > 0 && (
              <span className="status-pill active">
                <span className="dot" />
                {activeCount} 个活动连接
              </span>
            )}
            <button
              type="button"
              className={`status-pill ${config.settings.viewerPath ? "ready" : "warn"}`}
              onClick={() => setSettings(true)}
              title={config.settings.viewerPath || "点击配置 TigerVNC Viewer"}
            >
              <span className="dot" />
              {config.settings.viewerPath ? "TigerVNC 就绪" : "未配置 Viewer"}
            </button>
          </div>
        </header>

        <div className="page">
          {!native && (
            <div className="preview-banner">
              浏览器预览模式 · 连接与凭据功能需在桌面应用中使用
            </div>
          )}

          <section className="page-title">
            <h1>
              {view === "activity"
                ? "连接记录"
                : view === "host"
                  ? "本机被控"
                  : group || "全部机器"}
              <span className="title-dot">.</span>
            </h1>
            {view === "machines" && (
              <div className="page-title-actions">
                <button
                  type="button"
                  className="secondary"
                  onClick={openPasteImport}
                >
                  <ClipboardPaste size={15} />
                  粘贴导入
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() =>
                    setEditor({ ...newMachine(), group: group || "我的设备" })
                  }
                >
                  <Plus size={16} />
                  添加机器
                </button>
              </div>
            )}
          </section>

          {view === "machines" ? (
            <>
              <div className="list-toolbar">
                <div className="search">
                  <Search size={15} />
                  <input
                    aria-label="搜索机器"
                    placeholder="搜索名称、地址或备注…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {query && (
                    <button
                      type="button"
                      className="tiny"
                      aria-label="清除搜索"
                      onClick={() => setQuery("")}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
                <div className="toolbar-actions">
                  <button
                    type="button"
                    className="text-btn"
                    onClick={importConfig}
                  >
                    <ArrowDownToLine size={14} />
                    导入
                  </button>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={exportConfig}
                  >
                    <ArrowUpFromLine size={14} />
                    导出
                  </button>
                  <span className="divider" />
                  <span className="count-label">{filtered.length} 台</span>
                </div>
              </div>

              {config.machines.length === 0 ? (
                <div className="empty empty-hero">
                  <Monitor size={32} />
                  <h3>还没有远程机器</h3>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => setEditor(newMachine())}
                  >
                    <Plus size={16} />
                    添加第一台机器
                  </button>
                </div>
              ) : (
                <>
                  <section className="machine-grid">
                    {filtered.map((m) => (
                      <MachineCard
                        key={m.id}
                        machine={m}
                        session={sessions[m.id]}
                        menuOpen={menu === m.id}
                        onToggleMenu={() =>
                          setMenu(menu === m.id ? null : m.id)
                        }
                        onCloseMenu={() => setMenu(null)}
                        onConnect={() => startConnection(m)}
                        onDisconnect={() => disconnect(m.id)}
                        onEdit={() => setEditor({ ...m })}
                        onDuplicate={() =>
                          setEditor({
                            ...m,
                            id: crypto.randomUUID(),
                            name: `${m.name} 副本`,
                          })
                        }
                        onViewLogs={() => setView("activity")}
                        onDelete={() => setDeleteTarget(m)}
                        onCopyHost={() => copyHost(m)}
                        onInstallTool={(tool) => openRemoteInstall(m, tool)}
                      />
                    ))}
                    {!query && (
                      <button
                        type="button"
                        className="add-card"
                        onClick={() =>
                          setEditor({
                            ...newMachine(),
                            group: group || "我的设备",
                          })
                        }
                      >
                        <span>
                          <Plus size={20} />
                        </span>
                        <strong>添加机器</strong>
                      </button>
                    )}
                  </section>

                  {query && !filtered.length && (
                    <div className="empty">
                      <Search size={26} />
                      <h3>没有匹配的机器</h3>
                    </div>
                  )}
                </>
              )}
            </>
          ) : view === "host" ? (
            <HostView
              config={config}
              status={hostStatus}
              onConfig={setConfig}
              onStatus={setHostStatus}
              notify={notify}
            />
          ) : (
            <ActivityView
              logs={logs}
              machines={config.machines}
              onGoMachines={() => setView("machines")}
            />
          )}
        </div>
      </main>

      {editor && (
        <EditorModal
          machine={editor}
          existing={config.machines.some((m) => m.id === editor.id)}
          disabled={busy(sessions[editor.id])}
          onClose={() => setEditor(null)}
          onSave={(c) => {
            const savedId = editor.id;
            setConfig(c);
            setSessions((prev) =>
              prev[savedId]?.phase === "error"
                ? {
                    ...prev,
                    [savedId]: {
                      ...prev[savedId],
                      phase: "idle",
                      detail: "",
                    },
                  }
                : prev,
            );
            setEditor(null);
            notify("已保存");
          }}
          onConfig={setConfig}
          notify={notify}
        />
      )}

      {settings && (
        <SettingsModal
          config={config}
          onClose={() => setSettings(false)}
          onSave={(c) => {
            setConfig(c);
            setSettings(false);
            notify("设置已保存");
          }}
        />
      )}

      {connect && (
        <ConnectModal
          machine={connect}
          config={config}
          onConfig={setConfig}
          onClose={() => setConnect(null)}
          onStart={() => {
            setSessions((s) =>
              busy(s[connect.id])
                ? s
                : {
                    ...s,
                    [connect.id]: {
                      id: connect.id,
                      phase: "connecting",
                      detail: "正在连接…",
                      startedAt: Date.now(),
                    },
                  },
            );
            setConnect(null);
          }}
        />
      )}

      {deleteTarget && (
        <Modal
          title={`删除 ${deleteTarget.name}？`}
          sub="将移除本地配置和已保存的凭据。"
          onClose={() => setDeleteTarget(null)}
        >
          <div className="modal-actions">
            <button
              type="button"
              className="secondary"
              onClick={() => setDeleteTarget(null)}
            >
              取消
            </button>
            <button
              type="button"
              className="danger"
              onClick={async () => {
                try {
                  setConfig(
                    await call("delete_machine", { id: deleteTarget.id }),
                  );
                  setDeleteTarget(null);
                  notify("已删除");
                } catch (e) {
                  notify(errorMessage(e));
                }
              }}
            >
              删除
            </button>
          </div>
        </Modal>
      )}

      {pasteOpen && (
        <Modal
          title="粘贴导入机器配置"
          sub="支持从其他 DeskLink「本机被控」复制的配置片段、desklink:// 链接或 IP:端口。"
          onClose={() => setPasteOpen(false)}
          onSubmit={submitPasteImport}
        >
          <div className="modal-body">
            <Field label="配置内容">
              <textarea
                autoFocus
                className="paste-textarea"
                rows={4}
                value={pasteText}
                onChange={(e) => {
                  setPasteText(e.target.value);
                  if (pasteError) setPasteError("");
                }}
                placeholder={'例如：{"desklink":1,"name":"办公室主机","os":"windows","mode":"direct","host":"192.168.1.10","vncPort":5900} 或 192.168.1.10:5900'}
                spellCheck={false}
              />
            </Field>
            {pasteError && (
              <div className="error-box" role="alert">
                <AlertCircle size={16} />
                {pasteError}
              </div>
            )}
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="secondary"
              onClick={() => setPasteOpen(false)}
            >
              取消
            </button>
            <button type="submit" className="primary">
              <Check size={15} />
              解析并导入
            </button>
          </div>
        </Modal>
      )}

      {remoteInstall && (
        <Modal
          title={`远端一键安装 ${remoteInstall.tool}`}
          sub={`${remoteInstall.machine.name} (${remoteInstall.machine.username}@${remoteInstall.machine.host})`}
          onClose={() => !remoteInstalling && setRemoteInstall(null)}
          onSubmit={submitRemoteInstall}
        >
          <div className="modal-body">
            <div className="info-box">
              将通过 SSH 在远端主机执行包管理器安装（apt / dnf / pacman），安装完成后自动重试连接。
            </div>
            <Field
              label="远端 SSH / sudo 密码"
              hint={
                remoteInstall.sshSaved
                  ? "已检测到已保存的 SSH 密码，留空将直接使用。"
                  : "仅用于本次安装，不会被额外记录。"
              }
            >
              <input
                autoFocus
                type="password"
                value={remoteInstallPw}
                onChange={(e) => setRemoteInstallPw(e.target.value)}
                autoComplete="off"
                placeholder={
                  remoteInstall.sshSaved
                    ? "留空使用已保存的 SSH 密码"
                    : "输入远端登录密码"
                }
              />
            </Field>
            {remoteInstallError && (
              <div className="error-box" role="alert">
                <AlertCircle size={16} />
                {remoteInstallError}
              </div>
            )}
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={remoteInstalling}
              onClick={() => setRemoteInstall(null)}
            >
              取消
            </button>
            <button
              type="submit"
              className="primary"
              disabled={remoteInstalling}
            >
              {remoteInstalling ? (
                <LoaderCircle className="spin" size={14} />
              ) : (
                <Download size={14} />
              )}
              {remoteInstalling ? "正在安装…" : "安装并重试"}
            </button>
          </div>
        </Modal>
      )}

      {help && (
        <Modal title="使用说明" onClose={() => setHelp(false)}>
          <div className="help-steps">
            {[
              [
                "01",
                "本机被控与远端准备",
                "可在「本机被控」一键开启本机 VNC 被控（默认每次生成 8 位随机密码）；远端 Linux 支持自动识别 X11 / Wayland 并一键安装缺失工具。",
              ],
              [
                "02",
                "选择模式",
                "SSH + VNC 会自动建立加密隧道；VNC 直连适用于可信内网或 VPN。",
              ],
              [
                "03",
                "首次连接",
                "SSH 模式首次需核对主机指纹，勾选记住密码后下次可一键直连。",
              ],
              [
                "04",
                "断开释放",
                "关闭 Viewer 会自动释放本地隧道，远端桌面会话保持运行。",
              ],
            ].map(([n, t, d]) => (
              <div key={n}>
                <span>{n}</span>
                <section>
                  <h4>{t}</h4>
                  <p>{d}</p>
                </section>
              </div>
            ))}
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="primary"
              onClick={() => setHelp(false)}
            >
              关闭
              <Check size={15} />
            </button>
          </div>
        </Modal>
      )}

      {quit && (
        <Modal
          title="退出 DeskLink？"
          sub={`仍有 ${activeCount} 个活动连接，退出将关闭对应的 Viewer 与隧道。`}
          onClose={() => !quitting && setQuit(false)}
        >
          <div className="modal-actions">
            <button
              type="button"
              className="secondary"
              disabled={quitting}
              onClick={() => setQuit(false)}
            >
              取消
            </button>
            <button
              type="button"
              className="danger"
              disabled={quitting}
              onClick={confirmQuit}
            >
              {quitting ? <LoaderCircle className="spin" size={14} /> : null}
              断开并退出
            </button>
          </div>
        </Modal>
      )}

      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={16} />
          <span>{toast}</span>
          <button
            type="button"
            className="tiny"
            aria-label="关闭提示"
            onClick={() => setToast("")}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
