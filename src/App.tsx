import { useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clock3,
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
  Machine,
  Session,
  filterMachines,
  newMachine,
  usesEphemeralVnc,
} from "./model";
import { ActivityView } from "./components/ActivityView";
import { ConnectModal } from "./components/ConnectModal";
import { EditorModal } from "./components/EditorModal";
import { MachineCard } from "./components/MachineCard";
import { Modal } from "./components/Modal";
import { SettingsModal } from "./components/SettingsModal";
import { CredentialState, Log, busy, errorMessage } from "./components/shared";

export default function App() {
  const [config, setConfig] = useState<Config | null>(null);
  const [sessions, setSessions] = useState<Record<string, Session>>({});
  const [logs, setLogs] = useState<Log[]>([]);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [view, setView] = useState<"machines" | "activity">("machines");
  const [editor, setEditor] = useState<Machine | null>(null);
  const [settings, setSettings] = useState(false);
  const [help, setHelp] = useState(false);
  const [connect, setConnect] = useState<Machine | null>(null);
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
              {view === "activity" ? "连接记录" : group || "全部机器"}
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
              {view === "activity" ? "连接记录" : group || "全部机器"}
              <span className="title-dot">.</span>
            </h1>
            {view === "machines" && (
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

      {help && (
        <Modal title="使用说明" onClose={() => setHelp(false)}>
          <div className="help-steps">
            {[
              [
                "01",
                "远端准备",
                "Linux 需已登录 X11 桌面并安装 x11vnc；Windows/macOS 需先运行 VNC Server。",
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
