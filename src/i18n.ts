import { createContext, useContext } from "react";

export type Lang = "zh" | "en";

export const LANG_STORAGE_KEY = "vncdock-lang";

export function resolveLang(
  configured?: string | null,
  stored?: string | null,
  browserLang?: string | null,
): Lang {
  if (configured === "zh" || configured === "en") return configured;
  if (stored === "zh" || stored === "en") return stored;
  if ((browserLang ?? "").toLowerCase().startsWith("zh")) return "zh";
  return "en";
}

export function detectInitialLang(configured?: string | null): Lang {
  let stored: string | null = null;
  try {
    if (typeof localStorage !== "undefined") {
      stored = localStorage.getItem(LANG_STORAGE_KEY);
    }
  } catch {
    stored = null;
  }
  const browser = typeof navigator !== "undefined" ? navigator.language : null;
  return resolveLang(configured, stored, browser);
}

export function applyLangToDocument(lang: Lang): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
  if (typeof document !== "undefined") {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.title =
      lang === "zh" ? "VncDock · 远程连接" : "VncDock · Remote Desktop";
  }
}

const zh = {
  // Brand & App Shell
  "app.name": "VncDock",
  "app.starting": "正在启动…",
  "app.fatalTitle": "无法读取本地配置",
  "app.retry": "重试",
  "app.previewBanner": "浏览器预览模式 · 连接与凭据功能需在桌面应用中使用",
  "app.desktopOnlyExport": "请在桌面应用中导出",
  "app.desktopOnlyImport": "请在桌面应用中导入",
  "app.exported": "已导出配置",
  "app.imported": "已导入配置",
  "app.saved": "已保存",
  "app.deleted": "已删除",
  "app.settingsSaved": "设置已保存",
  "app.copied": "已复制 {text}",
  "app.closeToast": "关闭提示",
  "app.close": "关闭",
  "app.cancel": "取消",
  "app.save": "保存",
  "app.delete": "删除",
  "app.browse": "浏览",
  "app.clear": "清除",
  "app.defaultGroup": "我的设备",
  "app.ungrouped": "未分组",
  "app.copySuffix": " 副本",
  "app.jsonFilterName": "JSON 配置",
  "app.connectingDetail": "正在连接…",

  // Sidebar & Navigation
  "nav.allMachines": "全部机器",
  "nav.host": "本机被控",
  "nav.activity": "连接记录",
  "nav.groups": "分组",
  "nav.addMachine": "添加机器",
  "nav.settings": "设置",
  "nav.help": "使用说明",
  "nav.switchLangTitle": "切换语言 (中文 / English)",

  // Topbar
  "topbar.activeCount": "{count} 个活动连接",
  "topbar.viewerReady": "TigerVNC 就绪",
  "topbar.viewerMissing": "未配置 Viewer",
  "topbar.viewerMissingTitle": "点击配置 TigerVNC Viewer",

  // Machines View
  "machines.pasteImport": "粘贴导入",
  "machines.add": "添加机器",
  "machines.searchAria": "搜索机器",
  "machines.searchPlaceholder": "搜索名称、地址或备注…",
  "machines.clearSearchAria": "清除搜索",
  "machines.import": "导入",
  "machines.export": "导出",
  "machines.count": "{count} 台",
  "machines.emptyTitle": "还没有远程机器",
  "machines.addFirst": "添加第一台机器",
  "machines.noMatch": "没有匹配的机器",

  // Machine Card
  "card.manageAria": "管理 {name}",
  "card.edit": "编辑",
  "card.duplicate": "复制",
  "card.logs": "日志",
  "card.delete": "删除",
  "card.copyHostTitle": "点击复制地址",
  "card.modeSsh": "SSH + VNC",
  "card.modeDirect": "VNC 直连",
  "card.directLabel": "直连",
  "card.connect": "连接",
  "card.disconnect": "断开",
  "card.cancel": "取消",
  "card.editConfig": "修改配置",
  "card.installTool": "一键安装 {tool}",
  "card.statusIdle": "未连接",
  "card.statusError": "失败",
  "card.statusConnected": "已连接",
  "card.statusConnecting": "连接中",

  // Delete & Quit Modals
  "delete.title": "删除 {name}？",
  "delete.sub": "将移除本地配置和已保存的凭据。",
  "quit.title": "退出 VncDock？",
  "quit.sub": "仍有 {count} 个活动连接，退出将关闭对应的 Viewer 与隧道。",
  "quit.confirm": "断开并退出",

  // Paste Import Modal
  "paste.title": "粘贴导入机器配置",
  "paste.sub":
    "支持从其他 VncDock「本机被控」复制的配置片段、vncdock:// 链接或 IP:端口。",
  "paste.fieldLabel": "配置内容",
  "paste.placeholder":
    '例如：{"vncdock":1,"name":"办公室主机","os":"windows","mode":"direct","host":"192.168.1.10","vncPort":5900} 或 192.168.1.10:5900',
  "paste.invalid":
    "无法识别的格式，请粘贴 VncDock 连接配置、vncdock:// 链接或 IP:端口",
  "paste.submit": "解析并导入",
  "paste.parsedClipboard": "已从剪贴板解析配置，请核对后保存",
  "paste.parsed": "已解析配置，请核对后保存",

  // Remote Missing Tool Install Modal
  "remoteInstall.title": "远端一键安装 {tool}",
  "remoteInstall.info":
    "将通过 SSH 在远端主机执行包管理器安装（apt / dnf / pacman），安装完成后自动重试连接。",
  "remoteInstall.pwLabel": "远端 SSH / sudo 密码",
  "remoteInstall.pwHintSaved": "已检测到已保存的 SSH 密码，留空将直接使用。",
  "remoteInstall.pwHintEmpty": "仅用于本次安装，不会被额外记录。",
  "remoteInstall.pwPlaceholderSaved": "留空使用已保存的 SSH 密码",
  "remoteInstall.pwPlaceholderEmpty": "输入远端登录密码",
  "remoteInstall.pwRequired": "请输入远端 SSH / sudo 登录密码",
  "remoteInstall.installing": "正在安装…",
  "remoteInstall.submit": "安装并重试",
  "remoteInstall.success": "远端已安装 {tool}，正在重新连接…",

  // Help Modal
  "help.title": "使用说明",
  "help.s1Title": "本机被控与远端准备",
  "help.s1Desc":
    "可在「本机被控」一键开启本机 VNC 被控（默认每次生成 8 位随机密码）；远端 Linux 支持自动识别 X11 / Wayland 并一键安装缺失工具。",
  "help.s2Title": "选择模式",
  "help.s2Desc":
    "SSH + VNC 会自动建立加密隧道；VNC 直连适用于可信内网或 VPN。",
  "help.s3Title": "首次连接",
  "help.s3Desc":
    "SSH 模式首次需核对主机指纹，勾选记住密码后下次可一键直连。",
  "help.s4Title": "断开释放",
  "help.s4Desc": "关闭 Viewer 会自动释放本地隧道，远端桌面会话保持运行。",

  // Editor Modal
  "editor.titleEdit": "编辑机器",
  "editor.titleAdd": "添加机器",
  "editor.busyNotice": "连接进行中，请先断开后再修改配置。",
  "editor.name": "名称",
  "editor.namePlaceholder": "例如：实验室工作站",
  "editor.group": "分组",
  "editor.os": "远端系统",
  "editor.mode": "连接方式",
  "editor.modeSsh": "SSH 隧道 + VNC",
  "editor.modeDirect": "VNC 直连",
  "editor.networkSection": "网络地址",
  "editor.sshHost": "SSH 主机",
  "editor.vncHost": "VNC 主机",
  "editor.sshPort": "SSH 端口",
  "editor.vncPort": "VNC 端口",
  "editor.username": "用户名",
  "editor.auth": "认证方式",
  "editor.authPassword": "密码",
  "editor.authKey": "私钥",
  "editor.keyPath": "私钥文件",
  "editor.keyPathPlaceholder": "选择私钥路径",
  "editor.autoStartTitle": "自动启动远端桌面服务",
  "editor.autoStartDesc":
    "自动适配 Linux X11 (x11vnc) 与 Wayland (wayvnc / GNOME / KDE)",
  "editor.forceTcpTitle": "强制稳定 TCP（高丢包弱网优化）",
  "editor.forceTcpDesc":
    "延长 TCP 握手与保活容忍，并启用保守 Tight 压缩以提升高丢包网络可用性",
  "editor.credsSection": "登录凭据（存入系统凭据库）",
  "editor.vncAuthLabel": "VNC 认证方式",
  "editor.vncAuthAuto": "自动临时密码",
  "editor.vncAuthFixed": "固定 VNC 密码",
  "editor.keyPassphrase": "私钥口令（可选）",
  "editor.sshPassword": "SSH 密码",
  "editor.savedPlaceholder": "已保存（留空保持不变）",
  "editor.keyPassphrasePlaceholder": "无口令可留空",
  "editor.sshPasswordPlaceholder": "保存后可一键直连",
  "editor.vncPassword": "VNC 密码",
  "editor.vncTruncatedHint":
    "VNC 协议仅支持前 8 位 ASCII 字符，已自动截取。",
  "editor.vncEmptyHint": "留空时连接将在 Viewer 中输入",
  "editor.vncPasswordPlaceholder": "1–8 位 ASCII",
  "editor.note": "备注",
  "editor.optional": "可选",
  "editor.advanced": "高级选项",
  "editor.remoteVncHost": "远端 VNC 监听地址",
  "editor.remoteVncPort": "远端 VNC 端口",
  "editor.fallbackDisplay": "备用 DISPLAY",
  "editor.fallbackXauth": "备用 Xauthority",
  "editor.autoDetectPlaceholder": "留空则自动检测",
  "editor.remotePasswordFile": "远端 VNC 密码文件",
  "editor.customViewer": "专用 Viewer 路径",
  "editor.customViewerHint": "留空则使用全局设置。",
  "editor.clearAllCreds": "清除已保存密码",
  "editor.clearAllCredsDone": "已清除保存的密码",
  "editor.resetHostTrust": "重置主机信任",
  "editor.resetHostTrustDone": "已重置主机指纹信任",
  "editor.clearedSsh": "已清除 SSH 密码",
  "editor.clearedVnc": "已清除 VNC 密码",

  // Connect Modal
  "connect.titleFingerprint": "确认 SSH 主机指纹",
  "connect.titleConnect": "连接 {name}",
  "connect.desktopOnly": "请在桌面应用中发起连接",
  "connect.fingerprintHint":
    "核对无误后保存。若日后指纹变化，连接将被自动阻止。",
  "connect.useSavedTitle": "使用已保存凭据",
  "connect.useSavedPlaceholder": "留空使用已保存凭据",
  "connect.enterSshPlaceholder": "输入 SSH 密码",
  "connect.vncOptionalLabel": "VNC 密码（可选）",
  "connect.vncTruncatedHint":
    "VNC 协议仅支持前 8 位 ASCII 字符，已自动截取前 8 位。",
  "connect.vncManualHint": "留空时将在 Viewer 中手动输入。",
  "connect.useSavedPwPlaceholder": "留空使用已保存密码",
  "connect.remember": "记住本次输入的密码",
  "connect.trustAndContinue": "信任并继续",
  "connect.checking": "检查中…",
  "connect.verifyHost": "验证主机",
  "connect.submit": "连接",

  // Settings Modal
  "settings.title": "应用设置",
  "settings.language": "界面语言",
  "settings.langAuto": "跟随系统",
  "settings.langZh": "简体中文",
  "settings.langEn": "English",
  "settings.viewerPath": "TigerVNC Viewer 路径",
  "settings.viewerPlaceholder": "选择 vncviewer 可执行文件",
  "settings.autoDetect": "自动查找",
  "settings.viewerNotFound": "未自动检测到 TigerVNC Viewer，请手动选择",
  "settings.dataDir": "本地配置目录",

  // Activity View
  "activity.empty": "暂无连接记录",
  "activity.back": "返回机器列表",
  "activity.deletedMachine": "已删除机器",

  // Host View
  "host.unknownOs": "未知系统",
  "host.portInvalid": "端口必须为 1–65535 的整数",
  "host.fixedPwRequired": "启用固定密码时请先输入 1–8 位 VNC 密码",
  "host.configSaved": "被控配置已保存",
  "host.stopped": "已停止本机被控",
  "host.started": "本机被控已开启",
  "host.macRunning": "屏幕共享运行中",
  "host.macStopped": "未检测到屏幕共享服务",
  "host.pwRefreshed": "已刷新随机密码",
  "host.pwCopied": "已复制本次随机密码",
  "host.shareCopied": "已复制连接配置，可在其他 VncDock 粘贴导入",
  "host.sudoRequired": "请输入当前用户的系统登录密码（sudo）",
  "host.installedTool": "已安装 {tool}",
  "host.runningTitle": "本机被控运行中",
  "host.stoppedTitle": "本机被控未开启",
  "host.listeningPort": "监听 :{port}",
  "host.stoppedBadge": "已停止",
  "host.detecting": "正在检测本机环境…",
  "host.checkStatus": "检测状态",
  "host.stopBtn": "停止被控",
  "host.startBtn": "开启被控",
  "host.randomPwLabel": "本次随机访问密码",
  "host.copy": "复制",
  "host.refresh": "刷新",
  "host.missingTitle": "未检测到 {tool}",
  "host.missingLinuxDesc":
    "当前 Linux 桌面环境需要 {tool} 才能提供被控服务。",
  "host.missingWinDesc":
    "请安装 TigerVNC / TightVNC Server，或在下方手动指定服务端路径。",
  "host.installBtn": "一键安装 {tool}",
  "host.macGuideTitle": "macOS 原生屏幕共享开启步骤",
  "host.macStep1": "打开「系统设置」→「通用」→「共享」，开启「屏幕共享」。",
  "host.macStep2":
    "点击右侧信息图标，进入「电脑设置」，勾选「VNC 观察者可以使用密码控制屏幕」并设置密码。",
  "host.macStep3": "完成后点击上方「检测状态」确认端口 {port} 已就绪。",
  "host.serviceConfigTitle": "服务配置",
  "host.serviceConfigSub": "默认每次启动生成 8 位随机密码",
  "host.portLabel": "监听端口",
  "host.portHint": "默认 5900，修改后需重新开启生效。",
  "host.serverPathLabel": "VNC Server 路径（可选）",
  "host.serverPathHint": "留空自动检测内置或系统已安装的服务端。",
  "host.serverPathPlaceholder": "自动检测",
  "host.useFixedPwTitle": "使用固定密码",
  "host.useFixedPwDesc":
    "关闭时每次启动自动生成随机 8 位密码；开启后将使用存入系统凭据库的固定密码。",
  "host.fixedPwLabel": "固定 VNC 密码",
  "host.fixedPwHint": "1–8 位 ASCII 字符，安全存储于系统凭据库。",
  "host.fixedPwPlaceholder": "输入 1–8 位 ASCII 密码",
  "host.stopToEdit": "停止被控后可修改端口与密码模式",
  "host.saveConfigBtn": "保存配置",
  "host.shareTitle": "快速分享连接配置",
  "host.shareSub": "复制配置片段，在另一台设备的 VncDock 中「粘贴导入」",
  "host.shareHostLabel": "本机地址（可选）",
  "host.shareHostHint": "填写局域网 IP 或虚拟组网 IP，留空则复制模板。",
  "host.shareHostPlaceholder": "例如 192.168.1.10 或 100.x.y.z",
  "host.shareNameLabel": "显示名称（可选）",
  "host.shareNameHint": "导入后作为机器名称。",
  "host.shareNamePlaceholder": "例如：办公室台式机",
  "host.sharePortPreview": "端口 :{port}",
  "host.copyShareBtn": "复制连接配置",
  "host.installModalTitle": "一键安装 {tool}",
  "host.installModalSub":
    "将通过本机包管理器（apt / dnf / pacman）自动安装。",
  "host.sudoLabel": "本机登录密码（sudo）",
  "host.sudoHint": "仅用于本次执行安装命令，不会被保存。",
  "host.sudoPlaceholder": "输入当前用户密码",
  "host.installingBtn": "安装中…",
  "host.startInstallBtn": "开始安装",
  "host.defaultShareName": "本机桌面",

  // Validation (model.ts)
  "validate.name": "请填写机器名称",
  "validate.host": "请输入有效的 IP 地址或主机名",
  "validate.port": "端口必须为 1–65535 的整数",
  "validate.username": "请填写 SSH 用户名",
  "validate.vncHost": "请填写 SSH 侧 VNC 地址",
  "validate.keyPath": "请选择私钥文件",
  "validate.display": "显示号格式应为 :0 或 :1",
  "missingTool.fallback": "远端未安装 {tool}，无法共享桌面",

  // API Preview Mocks
  "api.previewDataLocation": "浏览器预览 · 数据不写入磁盘",
  "api.previewHostDetail": "浏览器预览模式 · 本机被控未启动",
  "api.previewStarted": "已在端口 {port} 启动（预览模拟）",
  "api.previewStopped": "已停止被控服务",
  "api.previewRefreshError": "仅在随机密码运行状态下可刷新密码",
  "api.previewInstalled": "已安装 {tool}（预览模拟）",
  "api.desktopOnly": "请在桌面应用中执行此操作",
} as const;

export type MessageKey = keyof typeof zh;

const en: Record<MessageKey, string> = {
  // Brand & App Shell
  "app.name": "VncDock",
  "app.starting": "Starting…",
  "app.fatalTitle": "Failed to load local configuration",
  "app.retry": "Retry",
  "app.previewBanner":
    "Browser Preview · Connections and credential storage require the desktop app",
  "app.desktopOnlyExport": "Export is only available in the desktop app",
  "app.desktopOnlyImport": "Import is only available in the desktop app",
  "app.exported": "Configuration exported",
  "app.imported": "Configuration imported",
  "app.saved": "Saved",
  "app.deleted": "Deleted",
  "app.settingsSaved": "Settings saved",
  "app.copied": "Copied {text}",
  "app.closeToast": "Dismiss notification",
  "app.close": "Close",
  "app.cancel": "Cancel",
  "app.save": "Save",
  "app.delete": "Delete",
  "app.browse": "Browse",
  "app.clear": "Clear",
  "app.defaultGroup": "My Devices",
  "app.ungrouped": "Ungrouped",
  "app.copySuffix": " Copy",
  "app.jsonFilterName": "JSON Configuration",
  "app.connectingDetail": "Connecting…",

  // Sidebar & Navigation
  "nav.allMachines": "All Machines",
  "nav.host": "Local Host",
  "nav.activity": "Activity",
  "nav.groups": "Groups",
  "nav.addMachine": "Add Machine",
  "nav.settings": "Settings",
  "nav.help": "Guide",
  "nav.switchLangTitle": "Switch language (中文 / English)",

  // Topbar
  "topbar.activeCount": "{count} active",
  "topbar.viewerReady": "TigerVNC Ready",
  "topbar.viewerMissing": "Viewer Not Set",
  "topbar.viewerMissingTitle": "Click to configure TigerVNC Viewer",

  // Machines View
  "machines.pasteImport": "Paste Import",
  "machines.add": "Add Machine",
  "machines.searchAria": "Search machines",
  "machines.searchPlaceholder": "Search name, host, or note…",
  "machines.clearSearchAria": "Clear search",
  "machines.import": "Import",
  "machines.export": "Export",
  "machines.count": "{count}",
  "machines.emptyTitle": "No remote machines yet",
  "machines.addFirst": "Add Your First Machine",
  "machines.noMatch": "No matching machines",

  // Machine Card
  "card.manageAria": "Manage {name}",
  "card.edit": "Edit",
  "card.duplicate": "Duplicate",
  "card.logs": "Logs",
  "card.delete": "Delete",
  "card.copyHostTitle": "Click to copy address",
  "card.modeSsh": "SSH + VNC",
  "card.modeDirect": "Direct VNC",
  "card.directLabel": "Direct",
  "card.connect": "Connect",
  "card.disconnect": "Disconnect",
  "card.cancel": "Cancel",
  "card.editConfig": "Edit",
  "card.installTool": "Install {tool}",
  "card.statusIdle": "Idle",
  "card.statusError": "Error",
  "card.statusConnected": "Connected",
  "card.statusConnecting": "Connecting",

  // Delete & Quit Modals
  "delete.title": "Delete {name}?",
  "delete.sub": "Local configuration and saved credentials will be removed.",
  "quit.title": "Quit VncDock?",
  "quit.sub":
    "{count} active session(s) will be closed along with their Viewer and tunnels.",
  "quit.confirm": "Disconnect & Quit",

  // Paste Import Modal
  "paste.title": "Paste Import Machine",
  "paste.sub":
    "Supports config snippets copied from VncDock Local Host, vncdock:// URIs, or IP:port.",
  "paste.fieldLabel": "Snippet",
  "paste.placeholder":
    'e.g. {"vncdock":1,"name":"Office PC","os":"windows","mode":"direct","host":"192.168.1.10","vncPort":5900} or 192.168.1.10:5900',
  "paste.invalid":
    "Unrecognized format. Paste a VncDock JSON snippet, vncdock:// URI, or IP:port.",
  "paste.submit": "Parse & Import",
  "paste.parsedClipboard": "Parsed from clipboard — review and save",
  "paste.parsed": "Snippet parsed — review and save",

  // Remote Missing Tool Install Modal
  "remoteInstall.title": "Install {tool} Remotely",
  "remoteInstall.info":
    "Installs via SSH using the remote package manager (apt / dnf / pacman), then retries automatically.",
  "remoteInstall.pwLabel": "Remote SSH / sudo Password",
  "remoteInstall.pwHintSaved":
    "Saved SSH password detected. Leave blank to reuse it.",
  "remoteInstall.pwHintEmpty":
    "Used only for this installation and not stored separately.",
  "remoteInstall.pwPlaceholderSaved": "Leave blank to use saved SSH password",
  "remoteInstall.pwPlaceholderEmpty": "Enter remote login password",
  "remoteInstall.pwRequired": "Please enter the remote SSH / sudo password",
  "remoteInstall.installing": "Installing…",
  "remoteInstall.submit": "Install & Retry",
  "remoteInstall.success": "Installed {tool} remotely, reconnecting…",

  // Help Modal
  "help.title": "Quick Guide",
  "help.s1Title": "Local Host & Remote Setup",
  "help.s1Desc":
    "Enable Local Host in one click (random 8-char password by default). Remote Linux auto-detects X11 / Wayland and supports one-click install.",
  "help.s2Title": "Connection Modes",
  "help.s2Desc":
    "SSH + VNC creates an encrypted tunnel automatically; Direct VNC is ideal for trusted LANs or VPNs.",
  "help.s3Title": "First Connection",
  "help.s3Desc":
    "Verify the SSH host fingerprint on first connect. Save credentials to reconnect in one click.",
  "help.s4Title": "Clean Teardown",
  "help.s4Desc":
    "Closing the Viewer automatically closes the local tunnel while keeping the remote desktop running.",

  // Editor Modal
  "editor.titleEdit": "Edit Machine",
  "editor.titleAdd": "Add Machine",
  "editor.busyNotice": "Disconnect the active session before editing.",
  "editor.name": "Name",
  "editor.namePlaceholder": "e.g. Lab Workstation",
  "editor.group": "Group",
  "editor.os": "Remote OS",
  "editor.mode": "Connection Mode",
  "editor.modeSsh": "SSH Tunnel + VNC",
  "editor.modeDirect": "Direct VNC",
  "editor.networkSection": "Network",
  "editor.sshHost": "SSH Host",
  "editor.vncHost": "VNC Host",
  "editor.sshPort": "SSH Port",
  "editor.vncPort": "VNC Port",
  "editor.username": "Username",
  "editor.auth": "Authentication",
  "editor.authPassword": "Password",
  "editor.authKey": "Private Key",
  "editor.keyPath": "Private Key File",
  "editor.keyPathPlaceholder": "Select private key path",
  "editor.autoStartTitle": "Auto-start remote desktop server",
  "editor.autoStartDesc":
    "Supports Linux X11 (x11vnc) and Wayland (wayvnc / GNOME / KDE)",
  "editor.forceTcpTitle": "Stable TCP Mode (High Packet-Loss)",
  "editor.forceTcpDesc":
    "Extends TCP timeouts & keepalive tolerance and uses conservative Tight compression for lossy links",
  "editor.credsSection": "Credentials (Stored in OS Keyring)",
  "editor.vncAuthLabel": "VNC Auth Mode",
  "editor.vncAuthAuto": "Ephemeral Password",
  "editor.vncAuthFixed": "Fixed VNC Password",
  "editor.keyPassphrase": "Key Passphrase (Optional)",
  "editor.sshPassword": "SSH Password",
  "editor.savedPlaceholder": "Saved (leave blank to keep)",
  "editor.keyPassphrasePlaceholder": "Leave blank if none",
  "editor.sshPasswordPlaceholder": "Save for one-click connect",
  "editor.vncPassword": "VNC Password",
  "editor.vncTruncatedHint":
    "VNC supports up to 8 ASCII characters; truncated automatically.",
  "editor.vncEmptyHint": "Leave blank to enter in Viewer when connecting",
  "editor.vncPasswordPlaceholder": "1–8 ASCII chars",
  "editor.note": "Note",
  "editor.optional": "Optional",
  "editor.advanced": "Advanced",
  "editor.remoteVncHost": "Remote VNC Bind Host",
  "editor.remoteVncPort": "Remote VNC Port",
  "editor.fallbackDisplay": "Fallback DISPLAY",
  "editor.fallbackXauth": "Fallback Xauthority",
  "editor.autoDetectPlaceholder": "Leave blank to auto-detect",
  "editor.remotePasswordFile": "Remote VNC Password File",
  "editor.customViewer": "Custom Viewer Path",
  "editor.customViewerHint": "Leave blank to use global setting.",
  "editor.clearAllCreds": "Clear Saved Passwords",
  "editor.clearAllCredsDone": "Saved passwords cleared",
  "editor.resetHostTrust": "Reset Host Fingerprint",
  "editor.resetHostTrustDone": "Host fingerprint trust reset",
  "editor.clearedSsh": "SSH password cleared",
  "editor.clearedVnc": "VNC password cleared",

  // Connect Modal
  "connect.titleFingerprint": "Verify SSH Host Fingerprint",
  "connect.titleConnect": "Connect to {name}",
  "connect.desktopOnly": "Connections require the desktop app",
  "connect.fingerprintHint":
    "Verify carefully before trusting. Future connections will be blocked if the fingerprint changes.",
  "connect.useSavedTitle": "Use saved credentials",
  "connect.useSavedPlaceholder": "Leave blank to use saved credential",
  "connect.enterSshPlaceholder": "Enter SSH password",
  "connect.vncOptionalLabel": "VNC Password (Optional)",
  "connect.vncTruncatedHint":
    "VNC supports up to 8 ASCII characters; truncated to 8.",
  "connect.vncManualHint": "Leave blank to enter manually in the Viewer.",
  "connect.useSavedPwPlaceholder": "Leave blank to use saved password",
  "connect.remember": "Remember entered password(s)",
  "connect.trustAndContinue": "Trust & Continue",
  "connect.checking": "Checking…",
  "connect.verifyHost": "Verify Host",
  "connect.submit": "Connect",

  // Settings Modal
  "settings.title": "Settings",
  "settings.language": "Language",
  "settings.langAuto": "System Default",
  "settings.langZh": "简体中文",
  "settings.langEn": "English",
  "settings.viewerPath": "TigerVNC Viewer Path",
  "settings.viewerPlaceholder": "Select vncviewer executable",
  "settings.autoDetect": "Auto-detect",
  "settings.viewerNotFound":
    "TigerVNC Viewer not found automatically. Please select it manually.",
  "settings.dataDir": "Local Config Directory",

  // Activity View
  "activity.empty": "No connection activity yet",
  "activity.back": "Back to Machines",
  "activity.deletedMachine": "Deleted Machine",

  // Host View
  "host.unknownOs": "Unknown OS",
  "host.portInvalid": "Port must be an integer between 1 and 65535",
  "host.fixedPwRequired":
    "Enter a 1–8 character VNC password when using fixed password mode",
  "host.configSaved": "Host settings saved",
  "host.stopped": "Local host stopped",
  "host.started": "Local host started",
  "host.macRunning": "Screen Sharing is active",
  "host.macStopped": "Screen Sharing not detected",
  "host.pwRefreshed": "Random password refreshed",
  "host.pwCopied": "Random password copied",
  "host.shareCopied":
    "Connection snippet copied — paste-import it in another VncDock",
  "host.sudoRequired": "Please enter your local login password (sudo)",
  "host.installedTool": "Installed {tool}",
  "host.runningTitle": "Local Host Running",
  "host.stoppedTitle": "Local Host Stopped",
  "host.listeningPort": "Listening :{port}",
  "host.stoppedBadge": "Stopped",
  "host.detecting": "Detecting local environment…",
  "host.checkStatus": "Check Status",
  "host.stopBtn": "Stop Host",
  "host.startBtn": "Start Host",
  "host.randomPwLabel": "Session Random Password",
  "host.copy": "Copy",
  "host.refresh": "Refresh",
  "host.missingTitle": "{tool} not found",
  "host.missingLinuxDesc":
    "Your Linux desktop session requires {tool} to share the screen.",
  "host.missingWinDesc":
    "Install TigerVNC / TightVNC Server, or pick a server binary below.",
  "host.installBtn": "Install {tool}",
  "host.macGuideTitle": "Enable macOS Native Screen Sharing",
  "host.macStep1":
    "Open System Settings → General → Sharing and turn on Screen Sharing.",
  "host.macStep2":
    "Click the info button, open Computer Settings, enable 'VNC viewers may control screen with password', and set a password.",
  "host.macStep3":
    "Click 'Check Status' above to confirm port {port} is listening.",
  "host.serviceConfigTitle": "Service Configuration",
  "host.serviceConfigSub": "Generates a fresh 8-char random password by default",
  "host.portLabel": "Listen Port",
  "host.portHint": "Default 5900. Restart host after changing.",
  "host.serverPathLabel": "VNC Server Path (Optional)",
  "host.serverPathHint": "Leave blank to auto-detect bundled or system server.",
  "host.serverPathPlaceholder": "Auto-detect",
  "host.useFixedPwTitle": "Use fixed password",
  "host.useFixedPwDesc":
    "When off, a random 8-char password is generated on each start; when on, uses the password stored in your OS keyring.",
  "host.fixedPwLabel": "Fixed VNC Password",
  "host.fixedPwHint": "1–8 ASCII characters, stored securely in OS keyring.",
  "host.fixedPwPlaceholder": "Enter 1–8 ASCII chars",
  "host.stopToEdit": "Stop local host to edit port or password mode",
  "host.saveConfigBtn": "Save Settings",
  "host.shareTitle": "Quick Share Snippet",
  "host.shareSub":
    "Copy a snippet and use 'Paste Import' on another VncDock client",
  "host.shareHostLabel": "Host Address (Optional)",
  "host.shareHostHint":
    "Enter your LAN or VPN IP, or leave blank to copy a template.",
  "host.shareHostPlaceholder": "e.g. 192.168.1.10 or 100.x.y.z",
  "host.shareNameLabel": "Display Name (Optional)",
  "host.shareNameHint": "Used as the machine name on import.",
  "host.shareNamePlaceholder": "e.g. Office Desktop",
  "host.sharePortPreview": "Port :{port}",
  "host.copyShareBtn": "Copy Config Snippet",
  "host.installModalTitle": "Install {tool}",
  "host.installModalSub":
    "Installs automatically via your system package manager (apt / dnf / pacman).",
  "host.sudoLabel": "Local Login Password (sudo)",
  "host.sudoHint": "Used only to run the install command; never saved.",
  "host.sudoPlaceholder": "Enter your login password",
  "host.installingBtn": "Installing…",
  "host.startInstallBtn": "Install",
  "host.defaultShareName": "Local Desktop",

  // Validation (model.ts)
  "validate.name": "Please enter a machine name",
  "validate.host": "Please enter a valid IP address or hostname",
  "validate.port": "Port must be an integer between 1 and 65535",
  "validate.username": "Please enter an SSH username",
  "validate.vncHost": "Please enter a remote VNC host address",
  "validate.keyPath": "Please select a private key file",
  "validate.display": "Display format should be :0 or :1",
  "missingTool.fallback": "{tool} is not installed on the remote host",

  // API Preview Mocks
  "api.previewDataLocation": "Browser Preview · Data is not written to disk",
  "api.previewHostDetail": "Browser Preview · Local host is stopped",
  "api.previewStarted": "Started on port {port} (preview mock)",
  "api.previewStopped": "Local host stopped",
  "api.previewRefreshError":
    "Password refresh is only available while running in random password mode",
  "api.previewInstalled": "Installed {tool} (preview mock)",
  "api.desktopOnly": "This action requires the desktop app",
};

const dictionaries: Record<Lang, Record<MessageKey, string>> = { zh, en };

export function translate(
  lang: Lang,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  let text = dictionaries[lang][key] ?? zh[key];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export type I18nValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
};

export const I18nContext = createContext<I18nValue>({
  lang: "zh",
  setLang: () => {},
  t: (key, vars) => translate("zh", key, vars),
});

export function useI18n() {
  return useContext(I18nContext);
}
