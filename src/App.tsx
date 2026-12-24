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
  I18nContext,
  Lang,
  MessageKey,
  applyLangToDocument,
  detectInitialLang,
  translate,
} from "./i18n";
import {
  Config,
  HostStatus,
  Machine,
  NativeStreamInfo,
  Session,
  filterMachines,
  isNativeMode,
  isSshMode,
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
import { StreamViewer } from "./components/StreamViewer";
import { CredentialState, Log, busy, errorMessage } from "./components/shared";

export default function App() {
  const [lang, setLangState] = useState<Lang>(() => detectInitialLang());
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
  const [activeStream, setActiveStream] = useState<{
    info: NativeStreamInfo;
    machine: Machine;
  } | null>(null);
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

  const setLang = (next: Lang) => {
    setLangState(next);
    applyLangToDocument(next);
  };

  const t = (key: MessageKey, vars?: Record<string, string | number>) =>
    translate(lang, key, vars);

  const i18nValue = useMemo(
    () => ({
      lang,
      setLang,
      t: (key: MessageKey, vars?: Record<string, string | number>) =>
        translate(lang, key, vars),
    }),
    [lang],
  );

  useEffect(() => {
    applyLangToDocument(lang);
    let active = true;
    call("set_language", { language: lang })
      .then(() =>
        Promise.all([
          call<HostStatus>("get_host_status").catch(() => null),
          call<Session[]>("get_sessions").catch(() => null),
        ]),
      )
      .then(([st, sess]) => {
        if (!active) return;
        if (st) setHostStatus(st);
        if (sess) setSessions(Object.fromEntries(sess.map((x) => [x.id, x])));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [lang]);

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

    (async () => {
      const initial = detectInitialLang();
      applyLangToDocument(initial);
      await call("set_language", { language: initial }).catch(() => {});

      try {
        const c = await call<Config>("load_config");
        if (disposed) return;
        const resolved = detectInitialLang(c.settings.language);
        applyLangToDocument(resolved);
        if (resolved !== initial) {
          await call("set_language", { language: resolved }).catch(() => {});
        }
        if (disposed) return;
        setLangState(resolved);
        setConfig(c);
      } catch (e) {
        if (!disposed) setFatal(errorMessage(e));
        return;
      }

      const [sess, initialLogs, hostSt] = await Promise.all([
        call<Session[]>("get_sessions").catch(() => null),
        call<Log[]>("get_logs").catch(() => null),
        call<HostStatus>("get_host_status").catch(() => null),
      ]);
      if (disposed) return;
      if (sess) setSessions(Object.fromEntries(sess.map((x) => [x.id, x])));
      if (initialLogs) {
        setLogs(
          initialLogs.map((item) => ({ ...item, seq: ++logSeq.current })),
        );
      }
      if (hostSt) setHostStatus(hostSt);
    })();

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
    setActiveStream((cur) => (cur?.info.id === id ? null : cur));
    try {
      await call("disconnect_machine", { id });
    } catch (e) {
      notify(errorMessage(e));
    }
  }

  async function startConnection(m: Machine) {
    const sshMode = isSshMode(m.mode);
    const nativeMode = isNativeMode(m.mode);
    if (
      !native ||
      (sshMode && !config?.knownHosts[`[${m.host}]:${m.sshPort}`])
    ) {
      setConnect(m);
      return;
    }

    try {
      const saved = await call<CredentialState>("credential_state", {
        id: m.id,
      });
      const sshReady = !sshMode || m.auth === "key" || saved.sshSaved;
      const vncReady = usesEphemeralVnc(m) || saved.vncSaved;
      if (sshReady && vncReady) {
        const payload = {
          id: m.id,
          credentials: {
            sshPassword: "",
            vncPassword: "",
            remember: false,
            useSaved: true,
          },
        };
        if (nativeMode) {
          const info = await call<NativeStreamInfo>(
            "start_native_stream",
            payload,
          );
          setActiveStream({ info, machine: m });
          return;
        }
        await call("connect_machine", payload);
        setSessions((s) =>
          busy(s[m.id])
            ? s
            : {
                ...s,
                [m.id]: {
                  id: m.id,
                  phase: "connecting",
                  detail: t("app.connectingDetail"),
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
      if (!native) throw Error(t("app.desktopOnlyExport"));
      const path = await save({
        defaultPath: "vncdock-machines.json",
        filters: [{ name: t("app.jsonFilterName"), extensions: ["json"] }],
      });
      if (path) {
        await call("export_config", { path });
        notify(t("app.exported"));
      }
    } catch (e) {
      notify(errorMessage(e));
    }
  }

  async function importConfig() {
    try {
      if (!native) throw Error(t("app.desktopOnlyImport"));
      const path = await open({
        filters: [{ name: t("app.jsonFilterName"), extensions: ["json"] }],
        multiple: false,
      });
      if (path) {
        setConfig(await call("import_config", { path }));
        notify(t("app.imported"));
      }
    } catch (e) {
      notify(errorMessage(e));
    }
  }

  async function copyHost(m: Machine) {
    const port = isSshMode(m.mode) ? m.sshPort : m.vncPort;
    const text = `${m.host}:${port}`;
    try {
      await navigator.clipboard.writeText(text);
      notify(t("app.copied", { text }));
    } catch {
      notify(text);
    }
  }

  async function openPasteImport() {
    try {
      const clip = await navigator.clipboard.readText();
      const parsed = parseMachineSnippet(clip, lang);
      if (parsed) {
        setEditor({ ...parsed, group: group || parsed.group });
        notify(t("paste.parsedClipboard"));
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
    const parsed = parseMachineSnippet(pasteText, lang);
    if (!parsed) {
      setPasteError(t("paste.invalid"));
      return;
    }
    setPasteOpen(false);
    setPasteText("");
    setPasteError("");
    setEditor({ ...parsed, group: group || parsed.group });
    notify(t("paste.parsed"));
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
      setRemoteInstallError(t("remoteInstall.pwRequired"));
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
      notify(t("remoteInstall.success", { tool }));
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
        <h2>{t("app.fatalTitle")}</h2>
        <p>{fatal}</p>
        <button
          type="button"
          className="primary"
          onClick={() => location.reload()}
        >
          {t("app.retry")}
        </button>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="loading">
        <LoaderCircle className="spin" size={18} />
        <span>{t("app.starting")}</span>
      </div>
    );
  }

  return (
    <I18nContext.Provider value={i18nValue}>
      <div className="app-shell">
        <aside className="sidebar">
          <div className="brand">
            <span className="brand-mark">
              <Link2 size={19} />
            </span>
            <span className="brand-name">{t("app.name")}</span>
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
              <span>{t("nav.allMachines")}</span>
              <span className="count">{config.machines.length}</span>
            </button>
            <button
              type="button"
              className={`nav-item ${view === "host" ? "selected" : ""}`}
              onClick={() => setView("host")}
            >
              <Cast size={16} />
              <span>{t("nav.host")}</span>
              {hostStatus?.running && <i className="live-dot" />}
            </button>
            <button
              type="button"
              className={`nav-item ${view === "activity" ? "selected" : ""}`}
              onClick={() => setView("activity")}
            >
              <Clock3 size={16} />
              <span>{t("nav.activity")}</span>
              {activeCount > 0 && <i className="live-dot" />}
            </button>
          </nav>

          <div className="nav-label group-label">
            <span>{t("nav.groups")}</span>
            <button
              type="button"
              className="tiny"
              aria-label={t("nav.addMachine")}
              onClick={() => setEditor(newMachine(lang))}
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
              <span>{t("nav.settings")}</span>
            </button>
            <button
              type="button"
              className="nav-item"
              onClick={() => setHelp(true)}
            >
              <CircleHelp size={16} />
              <span>{t("nav.help")}</span>
            </button>
          </div>
        </aside>

        <main>
          <header className="topbar">
            <div className="breadcrumb">
              <span>{t("app.name")}</span>
              <ChevronRight size={13} />
              <strong>
                {view === "activity"
                  ? t("nav.activity")
                  : view === "host"
                    ? t("nav.host")
                    : group || t("nav.allMachines")}
              </strong>
            </div>
            <div className="topbar-right">
              {activeCount > 0 && (
                <span className="status-pill active">
                  <span className="dot" />
                  {t("topbar.activeCount", { count: activeCount })}
                </span>
              )}
              <button
                type="button"
                className={`status-pill ${config.settings.viewerPath ? "ready" : "warn"}`}
                onClick={() => setSettings(true)}
                title={
                  config.settings.viewerPath || t("topbar.viewerMissingTitle")
                }
              >
                <span className="dot" />
                {config.settings.viewerPath
                  ? t("topbar.viewerReady")
                  : t("topbar.viewerMissing")}
              </button>
            </div>
          </header>

          <div className="page">
            {!native && (
              <div className="preview-banner">{t("app.previewBanner")}</div>
            )}

            <section className="page-title">
              <h1>
                {view === "activity"
                  ? t("nav.activity")
                  : view === "host"
                    ? t("nav.host")
                    : group || t("nav.allMachines")}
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
                    {t("machines.pasteImport")}
                  </button>
                  <button
                    type="button"
                    className="primary"
                    onClick={() =>
                      setEditor({
                        ...newMachine(lang),
                        group: group || t("app.defaultGroup"),
                      })
                    }
                  >
                    <Plus size={16} />
                    {t("machines.add")}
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
                      aria-label={t("machines.searchAria")}
                      placeholder={t("machines.searchPlaceholder")}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                    {query && (
                      <button
                        type="button"
                        className="tiny"
                        aria-label={t("machines.clearSearchAria")}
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
                      {t("machines.import")}
                    </button>
                    <button
                      type="button"
                      className="text-btn"
                      onClick={exportConfig}
                    >
                      <ArrowUpFromLine size={14} />
                      {t("machines.export")}
                    </button>
                    <span className="divider" />
                    <span className="count-label">
                      {t("machines.count", { count: filtered.length })}
                    </span>
                  </div>
                </div>

                {config.machines.length === 0 ? (
                  <div className="empty empty-hero">
                    <Monitor size={32} />
                    <h3>{t("machines.emptyTitle")}</h3>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => setEditor(newMachine(lang))}
                    >
                      <Plus size={16} />
                      {t("machines.addFirst")}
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
                              name: `${m.name}${t("app.copySuffix")}`,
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
                              ...newMachine(lang),
                              group: group || t("app.defaultGroup"),
                            })
                          }
                        >
                          <span>
                            <Plus size={20} />
                          </span>
                          <strong>{t("machines.add")}</strong>
                        </button>
                      )}
                    </section>

                    {query && !filtered.length && (
                      <div className="empty">
                        <Search size={26} />
                        <h3>{t("machines.noMatch")}</h3>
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
              notify(t("app.saved"));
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
              notify(t("app.settingsSaved"));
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
                        detail: t("app.connectingDetail"),
                        startedAt: Date.now(),
                      },
                    },
              );
              setConnect(null);
            }}
            onNativeStart={(info) => {
              setActiveStream({ info, machine: connect });
              setConnect(null);
            }}
          />
        )}

        {activeStream && (
          <StreamViewer
            stream={activeStream.info}
            machine={activeStream.machine}
            onDisconnect={() => disconnect(activeStream.info.id)}
          />
        )}

        {deleteTarget && (
          <Modal
            title={t("delete.title", { name: deleteTarget.name })}
            sub={t("delete.sub")}
            onClose={() => setDeleteTarget(null)}
          >
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => setDeleteTarget(null)}
              >
                {t("app.cancel")}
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
                    notify(t("app.deleted"));
                  } catch (e) {
                    notify(errorMessage(e));
                  }
                }}
              >
                {t("app.delete")}
              </button>
            </div>
          </Modal>
        )}

        {pasteOpen && (
          <Modal
            title={t("paste.title")}
            sub={t("paste.sub")}
            onClose={() => setPasteOpen(false)}
            onSubmit={submitPasteImport}
          >
            <div className="modal-body">
              <Field label={t("paste.fieldLabel")}>
                <textarea
                  autoFocus
                  className="paste-textarea"
                  rows={4}
                  value={pasteText}
                  onChange={(e) => {
                    setPasteText(e.target.value);
                    if (pasteError) setPasteError("");
                  }}
                  placeholder={t("paste.placeholder")}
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
                {t("app.cancel")}
              </button>
              <button type="submit" className="primary">
                <Check size={15} />
                {t("paste.submit")}
              </button>
            </div>
          </Modal>
        )}

        {remoteInstall && (
          <Modal
            title={t("remoteInstall.title", { tool: remoteInstall.tool })}
            sub={`${remoteInstall.machine.name} (${remoteInstall.machine.username}@${remoteInstall.machine.host})`}
            onClose={() => !remoteInstalling && setRemoteInstall(null)}
            onSubmit={submitRemoteInstall}
          >
            <div className="modal-body">
              <div className="info-box">{t("remoteInstall.info")}</div>
              <Field
                label={t("remoteInstall.pwLabel")}
                hint={
                  remoteInstall.sshSaved
                    ? t("remoteInstall.pwHintSaved")
                    : t("remoteInstall.pwHintEmpty")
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
                      ? t("remoteInstall.pwPlaceholderSaved")
                      : t("remoteInstall.pwPlaceholderEmpty")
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
                {t("app.cancel")}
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
                {remoteInstalling
                  ? t("remoteInstall.installing")
                  : t("remoteInstall.submit")}
              </button>
            </div>
          </Modal>
        )}

        {help && (
          <Modal title={t("help.title")} onClose={() => setHelp(false)}>
            <div className="help-steps">
              {[
                ["01", t("help.s1Title"), t("help.s1Desc")],
                ["02", t("help.s2Title"), t("help.s2Desc")],
                ["03", t("help.s3Title"), t("help.s3Desc")],
                ["04", t("help.s4Title"), t("help.s4Desc")],
              ].map(([n, title, desc]) => (
                <div key={n}>
                  <span>{n}</span>
                  <section>
                    <h4>{title}</h4>
                    <p>{desc}</p>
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
                {t("app.close")}
                <Check size={15} />
              </button>
            </div>
          </Modal>
        )}

        {quit && (
          <Modal
            title={t("quit.title")}
            sub={t("quit.sub", { count: activeCount })}
            onClose={() => !quitting && setQuit(false)}
          >
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                disabled={quitting}
                onClick={() => setQuit(false)}
              >
                {t("app.cancel")}
              </button>
              <button
                type="button"
                className="danger"
                disabled={quitting}
                onClick={confirmQuit}
              >
                {quitting ? <LoaderCircle className="spin" size={14} /> : null}
                {t("quit.confirm")}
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
              aria-label={t("app.closeToast")}
              onClick={() => setToast("")}
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </I18nContext.Provider>
  );
}
