import { createContext, useContext } from "react";

export type Lang = "zh" | "en" | "ja" | "ko";

export const SUPPORTED_LANGS: readonly Lang[] = ["zh", "en", "ja", "ko"] as const;

export const LANG_STORAGE_KEY = "vncdock-lang";

export function isLang(v?: string | null): v is Lang {
  return v === "zh" || v === "en" || v === "ja" || v === "ko";
}

export function localeFor(lang: Lang): string {
  switch (lang) {
    case "zh":
      return "zh-CN";
    case "ja":
      return "ja-JP";
    case "ko":
      return "ko-KR";
    default:
      return "en-US";
  }
}

export function resolveLang(
  configured?: string | null,
  stored?: string | null,
  browserLang?: string | null,
): Lang {
  if (isLang(configured)) return configured;
  if (isLang(stored)) return stored;
  const lower = (browserLang ?? "").toLowerCase();
  if (lower.startsWith("zh")) return "zh";
  if (lower.startsWith("ja")) return "ja";
  if (lower.startsWith("ko")) return "ko";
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
    document.documentElement.lang = localeFor(lang);
    const titles: Record<Lang, string> = {
      zh: "VncDock · 远程连接",
      en: "VncDock · Remote Desktop",
      ja: "VncDock · リモートデスクトップ",
      ko: "VncDock · 원격 데스크톱",
    };
    document.title = titles[lang];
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
  "card.modeNative": "H.264 原生",
  "card.modeSshNative": "SSH + H.264",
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
  "paste.defaultMachineName": "远程机器",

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
  "editor.modeNative": "H.264 原生直连",
  "editor.modeSshNative": "SSH 隧道 + H.264",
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
  "editor.tabBasic": "基本配置",
  "editor.tabDisplay": "画面设置",
  "editor.displayDpiLabel": "缩放模式（DPI）",
  "editor.displayDpiNative": "100% 原始像素（默认）",
  "editor.displayDpiSystem": "跟随系统缩放",
  "editor.displayDpiHint":
    "原始像素可避免高分屏缩放发虚（Windows 下自动启用高 DPI 感知）。",
  "editor.displayEncodingLabel": "画面编码",
  "editor.displayEncodingAuto": "自动（默认）",
  "editor.displayCompressLabel": "压缩级别（0–9）",
  "editor.displayQualityLabel": "画质级别（0–9）",
  "editor.displayEncodingAutoHint":
    "当前为自动编码；选择手动编码后，以上压缩与画质级别将生效。",
  "editor.displayRemoteResizeTitle": "允许远端自适应窗口分辨率",
  "editor.displayRemoteResizeDesc":
    "调整 Viewer 窗口大小时请求远端桌面同步调整分辨率。",
  "editor.displayViewOnlyTitle": "只读模式",
  "editor.displayViewOnlyDesc": "仅观看远端画面，禁止发送鼠标与键盘输入。",
  "editor.displayFullScreenTitle": "启动时全屏",
  "editor.displayFullScreenDesc":
    "连接建立后以全屏模式打开 Viewer（按 F8 可呼出菜单）。",
  "editor.displayReset": "恢复默认",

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
  "settings.langJa": "日本語",
  "settings.langKo": "한국어",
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
  "host.protocolLabel": "传输协议",
  "host.protocolH264": "H.264 原生流（推荐）",
  "host.protocolVnc": "兼容 VNC",
  "host.protocolHint": "H.264 原生流低延迟高画质，兼容 VNC 可供传统客户端连接。",
  "stream.connecting": "正在连接画面流…",
  "stream.waitingFrame": "已连接，等待首帧画面…",
  "stream.noWebCodecs":
    "当前运行环境不支持 WebCodecs VideoDecoder，无法解码 H.264 画面。",
  "stream.disconnected": "画面流连接已断开",
  "stream.scaleNative": "100%",
  "stream.scaleFit": "适应窗口",
  "stream.fullscreen": "全屏",
  "stream.exitFullscreen": "退出全屏",
  "stream.refreshFrame": "刷新画面",
  "stream.syncClipboard": "同步剪贴板",
  "stream.disconnect": "断开",
  "stream.viewOnlyBadge": "只读",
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
  "card.modeNative": "Native H.264",
  "card.modeSshNative": "SSH + H.264",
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
  "paste.defaultMachineName": "Remote Machine",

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
  "editor.modeNative": "Direct H.264 (Native)",
  "editor.modeSshNative": "SSH Tunnel + H.264",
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
  "editor.tabBasic": "General",
  "editor.tabDisplay": "Display",
  "editor.displayDpiLabel": "DPI Scaling",
  "editor.displayDpiNative": "100% Native Pixels (Default)",
  "editor.displayDpiSystem": "Follow System Scaling",
  "editor.displayDpiHint":
    "Prevents blurry HiDPI scaling (enables high-DPI awareness on Windows).",
  "editor.displayEncodingLabel": "Encoding",
  "editor.displayEncodingAuto": "Auto (Default)",
  "editor.displayCompressLabel": "Compression Level (0–9)",
  "editor.displayQualityLabel": "Quality Level (0–9)",
  "editor.displayEncodingAutoHint":
    "Auto encoding is active; compression and quality levels apply when a manual encoding is selected.",
  "editor.displayRemoteResizeTitle": "Allow remote resolution resize",
  "editor.displayRemoteResizeDesc":
    "Resizing the Viewer window asks the remote desktop to resize accordingly.",
  "editor.displayViewOnlyTitle": "View-only mode",
  "editor.displayViewOnlyDesc":
    "Watch the remote screen without sending mouse or keyboard input.",
  "editor.displayFullScreenTitle": "Start in full screen",
  "editor.displayFullScreenDesc":
    "Open the Viewer in full screen on connect (press F8 for menu).",
  "editor.displayReset": "Reset to Defaults",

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
  "settings.langJa": "日本語",
  "settings.langKo": "한국어",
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
  "host.protocolLabel": "Protocol",
  "host.protocolH264": "Native H.264 Stream (Recommended)",
  "host.protocolVnc": "Legacy VNC",
  "host.protocolHint":
    "Native H.264 offers low latency and sharp video; Legacy VNC works with classic VNC clients.",
  "stream.connecting": "Connecting to video stream…",
  "stream.waitingFrame": "Connected, waiting for first frame…",
  "stream.noWebCodecs":
    "WebCodecs VideoDecoder is not supported in this runtime and cannot decode H.264 video.",
  "stream.disconnected": "Stream connection closed",
  "stream.scaleNative": "100%",
  "stream.scaleFit": "Fit",
  "stream.fullscreen": "Fullscreen",
  "stream.exitFullscreen": "Exit Fullscreen",
  "stream.refreshFrame": "Refresh Frame",
  "stream.syncClipboard": "Sync Clipboard",
  "stream.disconnect": "Disconnect",
  "stream.viewOnlyBadge": "View-only",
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

const ja: Record<MessageKey, string> = {
  // Brand & App Shell
  "app.name": "VncDock",
  "app.starting": "起動中…",
  "app.fatalTitle": "ローカル設定を読み込めません",
  "app.retry": "再試行",
  "app.previewBanner":
    "ブラウザプレビュー · 接続と認証情報の保存はデスクトップアプリで利用できます",
  "app.desktopOnlyExport": "エクスポートはデスクトップアプリでのみ利用できます",
  "app.desktopOnlyImport": "インポートはデスクトップアプリでのみ利用できます",
  "app.exported": "設定をエクスポートしました",
  "app.imported": "設定をインポートしました",
  "app.saved": "保存しました",
  "app.deleted": "削除しました",
  "app.settingsSaved": "設定を保存しました",
  "app.copied": "{text} をコピーしました",
  "app.closeToast": "通知を閉じる",
  "app.close": "閉じる",
  "app.cancel": "キャンセル",
  "app.save": "保存",
  "app.delete": "削除",
  "app.browse": "参照",
  "app.clear": "クリア",
  "app.defaultGroup": "マイデバイス",
  "app.ungrouped": "未分類",
  "app.copySuffix": " コピー",
  "app.jsonFilterName": "JSON 設定",
  "app.connectingDetail": "接続中…",

  // Sidebar & Navigation
  "nav.allMachines": "すべてのマシン",
  "nav.host": "ローカルホスト",
  "nav.activity": "接続履歴",
  "nav.groups": "グループ",
  "nav.addMachine": "マシンを追加",
  "nav.settings": "設定",
  "nav.help": "使い方",
  "nav.switchLangTitle": "言語を切り替え",

  // Topbar
  "topbar.activeCount": "{count} 件接続中",
  "topbar.viewerReady": "TigerVNC 準備完了",
  "topbar.viewerMissing": "Viewer 未設定",
  "topbar.viewerMissingTitle": "クリックして TigerVNC Viewer を設定",

  // Machines View
  "machines.pasteImport": "貼り付けインポート",
  "machines.add": "マシンを追加",
  "machines.searchAria": "マシンを検索",
  "machines.searchPlaceholder": "名前、アドレス、メモで検索…",
  "machines.clearSearchAria": "検索をクリア",
  "machines.import": "インポート",
  "machines.export": "エクスポート",
  "machines.count": "{count} 台",
  "machines.emptyTitle": "リモートマシンがまだありません",
  "machines.addFirst": "最初のマシンを追加",
  "machines.noMatch": "一致するマシンがありません",

  // Machine Card
  "card.manageAria": "{name} を管理",
  "card.edit": "編集",
  "card.duplicate": "複製",
  "card.logs": "ログ",
  "card.delete": "削除",
  "card.copyHostTitle": "クリックしてアドレスをコピー",
  "card.modeSsh": "SSH + VNC",
  "card.modeDirect": "VNC 直接接続",
  "card.modeNative": "H.264 ネイティブ",
  "card.modeSshNative": "SSH + H.264",
  "card.directLabel": "直接",
  "card.connect": "接続",
  "card.disconnect": "切断",
  "card.cancel": "キャンセル",
  "card.editConfig": "設定を編集",
  "card.installTool": "{tool} をインストール",
  "card.statusIdle": "未接続",
  "card.statusError": "エラー",
  "card.statusConnected": "接続済み",
  "card.statusConnecting": "接続中",

  // Delete & Quit Modals
  "delete.title": "{name} を削除しますか？",
  "delete.sub": "ローカル設定と保存済みの認証情報が削除されます。",
  "quit.title": "VncDock を終了しますか？",
  "quit.sub":
    "{count} 件の接続がアクティブです。終了すると Viewer とトンネルが閉じられます。",
  "quit.confirm": "切断して終了",

  // Paste Import Modal
  "paste.title": "貼り付けインポート",
  "paste.sub":
    "他の VncDock「ローカルホスト」からコピーした設定、vncdock:// リンク、または IP:ポートに対応しています。",
  "paste.fieldLabel": "設定内容",
  "paste.placeholder":
    '例: {"vncdock":1,"name":"オフィスPC","os":"windows","mode":"direct","host":"192.168.1.10","vncPort":5900} または 192.168.1.10:5900',
  "paste.invalid":
    "形式を認識できません。VncDock の JSON 設定、vncdock:// リンク、または IP:ポートを貼り付けてください。",
  "paste.submit": "解析してインポート",
  "paste.parsedClipboard": "クリップボードから解析しました。内容を確認して保存してください",
  "paste.parsed": "解析しました。内容を確認して保存してください",
  "paste.defaultMachineName": "リモートマシン",

  // Remote Missing Tool Install Modal
  "remoteInstall.title": "リモートに {tool} をインストール",
  "remoteInstall.info":
    "SSH 経由でリモートのパッケージマネージャ（apt / dnf / pacman）を実行し、完了後に自動で再接続します。",
  "remoteInstall.pwLabel": "リモート SSH / sudo パスワード",
  "remoteInstall.pwHintSaved":
    "保存済みの SSH パスワードがあります。空欄のまま使用できます。",
  "remoteInstall.pwHintEmpty":
    "今回のインストールのみに使用され、別途保存されません。",
  "remoteInstall.pwPlaceholderSaved": "空欄で保存済みの SSH パスワードを使用",
  "remoteInstall.pwPlaceholderEmpty": "リモートのログインパスワードを入力",
  "remoteInstall.pwRequired": "リモートの SSH / sudo パスワードを入力してください",
  "remoteInstall.installing": "インストール中…",
  "remoteInstall.submit": "インストールして再接続",
  "remoteInstall.success": "リモートに {tool} をインストールしました。再接続中…",

  // Help Modal
  "help.title": "使い方",
  "help.s1Title": "ローカルホストとリモート準備",
  "help.s1Desc":
    "「ローカルホスト」からワンクリックで VNC ホストを開始できます（既定は8文字ランダムパスワード）。リモート Linux は X11 / Wayland を自動判定しワンクリック導入に対応します。",
  "help.s2Title": "接続モード",
  "help.s2Desc":
    "SSH + VNC は暗号化トンネルを自動構築します。VNC 直接接続は信頼できる LAN や VPN 向けです。",
  "help.s3Title": "初回接続",
  "help.s3Desc":
    "SSH モードでは初回にホスト指紋を確認します。パスワードを保存すると次回からワンクリックで接続できます。",
  "help.s4Title": "切断とクリーンアップ",
  "help.s4Desc":
    "Viewer を閉じるとローカルトンネルが自動解放され、リモートデスクトップは稼働したまま維持されます。",

  // Editor Modal
  "editor.titleEdit": "マシンを編集",
  "editor.titleAdd": "マシンを追加",
  "editor.busyNotice": "接続中です。設定を変更する前に切断してください。",
  "editor.name": "名前",
  "editor.namePlaceholder": "例：開発ワークステーション",
  "editor.group": "グループ",
  "editor.os": "リモート OS",
  "editor.mode": "接続方式",
  "editor.modeSsh": "SSH トンネル + VNC",
  "editor.modeDirect": "VNC 直接接続",
  "editor.modeNative": "H.264 直接接続",
  "editor.modeSshNative": "SSH トンネル + H.264",
  "editor.networkSection": "ネットワーク",
  "editor.sshHost": "SSH ホスト",
  "editor.vncHost": "VNC ホスト",
  "editor.sshPort": "SSH ポート",
  "editor.vncPort": "VNC ポート",
  "editor.username": "ユーザー名",
  "editor.auth": "認証方式",
  "editor.authPassword": "パスワード",
  "editor.authKey": "秘密鍵",
  "editor.keyPath": "秘密鍵ファイル",
  "editor.keyPathPlaceholder": "秘密鍵のパスを選択",
  "editor.autoStartTitle": "リモートデスクトップサービスを自動起動",
  "editor.autoStartDesc":
    "Linux X11 (x11vnc) と Wayland (wayvnc / GNOME / KDE) に自動対応",
  "editor.forceTcpTitle": "安定 TCP モード（高パケットロス向け）",
  "editor.forceTcpDesc":
    "TCP タイムアウトとキープアライブ許容を延長し、不安定な回線向けに保守的な Tight 圧縮を使用します",
  "editor.credsSection": "ログイン認証情報（OS キーリングに保存）",
  "editor.vncAuthLabel": "VNC 認証方式",
  "editor.vncAuthAuto": "一時ランダムパスワード",
  "editor.vncAuthFixed": "固定 VNC パスワード",
  "editor.keyPassphrase": "鍵パスフレーズ（任意）",
  "editor.sshPassword": "SSH パスワード",
  "editor.savedPlaceholder": "保存済み（空欄で維持）",
  "editor.keyPassphrasePlaceholder": "未設定の場合は空欄",
  "editor.sshPasswordPlaceholder": "保存するとワンクリック接続可能",
  "editor.vncPassword": "VNC パスワード",
  "editor.vncTruncatedHint":
    "VNC は先頭8文字の ASCII のみ対応のため自動切り詰めしました。",
  "editor.vncEmptyHint": "空欄の場合は Viewer 起動時に入力します",
  "editor.vncPasswordPlaceholder": "1–8 文字 ASCII",
  "editor.note": "メモ",
  "editor.optional": "任意",
  "editor.advanced": "詳細オプション",
  "editor.remoteVncHost": "リモート VNC 待受アドレス",
  "editor.remoteVncPort": "リモート VNC ポート",
  "editor.fallbackDisplay": "予備 DISPLAY",
  "editor.fallbackXauth": "予備 Xauthority",
  "editor.autoDetectPlaceholder": "空欄で自動検出",
  "editor.remotePasswordFile": "リモート VNC パスワードファイル",
  "editor.customViewer": "専用 Viewer パス",
  "editor.customViewerHint": "空欄の場合は全体設定を使用します。",
  "editor.clearAllCreds": "保存済みパスワードを削除",
  "editor.clearAllCredsDone": "保存済みパスワードを削除しました",
  "editor.resetHostTrust": "ホスト信頼をリセット",
  "editor.resetHostTrustDone": "ホスト指紋の信頼をリセットしました",
  "editor.clearedSsh": "SSH パスワードを削除しました",
  "editor.clearedVnc": "VNC パスワードを削除しました",
  "editor.tabBasic": "基本設定",
  "editor.tabDisplay": "画面設定",
  "editor.displayDpiLabel": "スケーリング（DPI）",
  "editor.displayDpiNative": "100% 等倍ピクセル（既定）",
  "editor.displayDpiSystem": "システム倍率に従う",
  "editor.displayDpiHint":
    "高 DPI 環境でのぼやけを防ぎます（Windows で高 DPI 対応を有効化）。",
  "editor.displayEncodingLabel": "画面エンコード",
  "editor.displayEncodingAuto": "自動（既定）",
  "editor.displayCompressLabel": "圧縮レベル（0–9）",
  "editor.displayQualityLabel": "画質レベル（0–9）",
  "editor.displayEncodingAutoHint":
    "自動エンコードが有効です。手動エンコード選択時に圧縮・画質レベルが適用されます。",
  "editor.displayRemoteResizeTitle": "リモート解像度の自動調整を許可",
  "editor.displayRemoteResizeDesc":
    "Viewer ウィンドウのサイズ変更に合わせてリモート解像度を調整します。",
  "editor.displayViewOnlyTitle": "表示専用モード",
  "editor.displayViewOnlyDesc":
    "画面の閲覧のみ行い、マウスやキーボード入力を送信しません。",
  "editor.displayFullScreenTitle": "フルスクリーンで起動",
  "editor.displayFullScreenDesc":
    "接続時にフルスクリーンで開きます（F8 キーでメニュー表示）。",
  "editor.displayReset": "既定値に戻す",

  // Connect Modal
  "connect.titleFingerprint": "SSH ホスト指紋の確認",
  "connect.titleConnect": "{name} に接続",
  "connect.desktopOnly": "接続はデスクトップアプリで実行してください",
  "connect.fingerprintHint":
    "内容を確認して保存してください。今後指紋が変化した場合、接続は自動ブロックされます。",
  "connect.useSavedTitle": "保存済みの認証情報を使用",
  "connect.useSavedPlaceholder": "空欄で保存済み認証情報を使用",
  "connect.enterSshPlaceholder": "SSH パスワードを入力",
  "connect.vncOptionalLabel": "VNC パスワード（任意）",
  "connect.vncTruncatedHint":
    "VNC は先頭8文字の ASCII のみ対応のため8文字に切り詰めました。",
  "connect.vncManualHint": "空欄の場合は Viewer で手動入力します。",
  "connect.useSavedPwPlaceholder": "空欄で保存済みパスワードを使用",
  "connect.remember": "入力したパスワードを保存する",
  "connect.trustAndContinue": "信頼して続行",
  "connect.checking": "確認中…",
  "connect.verifyHost": "ホストを検証",
  "connect.submit": "接続",

  // Settings Modal
  "settings.title": "アプリ設定",
  "settings.language": "表示言語",
  "settings.langAuto": "システムに従う",
  "settings.langZh": "简体中文",
  "settings.langEn": "English",
  "settings.langJa": "日本語",
  "settings.langKo": "한국어",
  "settings.viewerPath": "TigerVNC Viewer パス",
  "settings.viewerPlaceholder": "vncviewer 実行ファイルを選択",
  "settings.autoDetect": "自動検出",
  "settings.viewerNotFound":
    "TigerVNC Viewer が見つかりませんでした。手動で選択してください。",
  "settings.dataDir": "ローカル設定ディレクトリ",

  // Activity View
  "activity.empty": "接続履歴はまだありません",
  "activity.back": "マシン一覧へ戻る",
  "activity.deletedMachine": "削除済みマシン",

  // Host View
  "host.unknownOs": "不明な OS",
  "host.portInvalid": "ポートは 1–65535 の整数で指定してください",
  "host.fixedPwRequired":
    "固定パスワードを有効にする場合は 1–8 文字の VNC パスワードを入力してください",
  "host.configSaved": "ホスト設定を保存しました",
  "host.stopped": "ローカルホストを停止しました",
  "host.started": "ローカルホストを開始しました",
  "host.macRunning": "画面共有は稼働中です",
  "host.macStopped": "画面共有サービスが検出されませんでした",
  "host.pwRefreshed": "ランダムパスワードを更新しました",
  "host.pwCopied": "ランダムパスワードをコピーしました",
  "host.shareCopied":
    "接続設定をコピーしました。他の VncDock で「貼り付けインポート」できます",
  "host.sudoRequired": "現在のユーザーのログインパスワード（sudo）を入力してください",
  "host.installedTool": "{tool} をインストールしました",
  "host.runningTitle": "ローカルホスト稼働中",
  "host.stoppedTitle": "ローカルホスト停止中",
  "host.listeningPort": "待受 :{port}",
  "host.stoppedBadge": "停止中",
  "host.detecting": "ローカル環境を検出中…",
  "host.checkStatus": "状態を確認",
  "host.stopBtn": "ホストを停止",
  "host.startBtn": "ホストを開始",
  "host.randomPwLabel": "今回のランダムパスワード",
  "host.copy": "コピー",
  "host.refresh": "更新",
  "host.missingTitle": "{tool} が見つかりません",
  "host.missingLinuxDesc":
    "現在の Linux デスクトップ環境で画面共有するには {tool} が必要です。",
  "host.missingWinDesc":
    "TigerVNC / TightVNC Server をインストールするか、下でサーバーパスを指定してください。",
  "host.installBtn": "{tool} をインストール",
  "host.macGuideTitle": "macOS 標準の画面共有を有効にする手順",
  "host.macStep1":
    "「システム設定」→「一般」→「共有」を開き、「画面共有」をオンにします。",
  "host.macStep2":
    "右側の情報ボタンから「コンピュータ設定」を開き、「VNC 視聴者がパスワードで画面を操作することを許可」を有効にしてパスワードを設定します。",
  "host.macStep3":
    "完了後、上の「状態を確認」をクリックしてポート {port} が待機中であることを確認します。",
  "host.serviceConfigTitle": "サービス設定",
  "host.serviceConfigSub": "既定では起動ごとに8文字のランダムパスワードを生成",
  "host.portLabel": "待受ポート",
  "host.portHint": "既定は 5900。変更後は再起動で反映されます。",
  "host.protocolLabel": "転送プロトコル",
  "host.protocolH264": "H.264 ネイティブ（推奨）",
  "host.protocolVnc": "互換 VNC",
  "host.protocolHint":
    "H.264 ネイティブは低遅延・高画質、互換 VNC は従来の VNC クライアント向けです。",
  "stream.connecting": "映像ストリームに接続中…",
  "stream.waitingFrame": "接続済み、最初のフレームを待機中…",
  "stream.noWebCodecs":
    "この環境は WebCodecs VideoDecoder に非対応のため、H.264 映像をデコードできません。",
  "stream.disconnected": "映像ストリームが切断されました",
  "stream.scaleNative": "100%",
  "stream.scaleFit": "画面に合わせる",
  "stream.fullscreen": "全画面",
  "stream.exitFullscreen": "全画面解除",
  "stream.refreshFrame": "画面を更新",
  "stream.syncClipboard": "クリップボード同期",
  "stream.disconnect": "切断",
  "stream.viewOnlyBadge": "表示専用",
  "host.serverPathLabel": "VNC Server パス（任意）",
  "host.serverPathHint": "空欄で同梱またはシステム導入済みサーバーを自動検出。",
  "host.serverPathPlaceholder": "自動検出",
  "host.useFixedPwTitle": "固定パスワードを使用",
  "host.useFixedPwDesc":
    "オフの場合は起動ごとに8文字のランダムパスワードを生成。オンの場合は OS キーリングの固定パスワードを使用します。",
  "host.fixedPwLabel": "固定 VNC パスワード",
  "host.fixedPwHint": "1–8 文字の ASCII。OS キーリングに安全に保存されます。",
  "host.fixedPwPlaceholder": "1–8 文字の ASCII を入力",
  "host.stopToEdit": "ポートやパスワード方式の変更は停止後に行えます",
  "host.saveConfigBtn": "設定を保存",
  "host.shareTitle": "接続設定のクイック共有",
  "host.shareSub":
    "設定スニペットをコピーし、別端末の VncDock で「貼り付けインポート」",
  "host.shareHostLabel": "ホストアドレス（任意）",
  "host.shareHostHint":
    "LAN IP または VPN IP を入力。空欄の場合はテンプレートをコピーします。",
  "host.shareHostPlaceholder": "例: 192.168.1.10 または 100.x.y.z",
  "host.shareNameLabel": "表示名（任意）",
  "host.shareNameHint": "インポート時のマシン名として使用されます。",
  "host.shareNamePlaceholder": "例：オフィスデスクトップ",
  "host.sharePortPreview": "ポート :{port}",
  "host.copyShareBtn": "接続設定をコピー",
  "host.installModalTitle": "{tool} をインストール",
  "host.installModalSub":
    "システムのパッケージマネージャ（apt / dnf / pacman）で自動インストールします。",
  "host.sudoLabel": "ローカルログインパスワード（sudo）",
  "host.sudoHint": "インストール実行にのみ使用され、保存されません。",
  "host.sudoPlaceholder": "ログインパスワードを入力",
  "host.installingBtn": "インストール中…",
  "host.startInstallBtn": "インストール開始",
  "host.defaultShareName": "ローカルデスクトップ",

  // Validation (model.ts)
  "validate.name": "マシン名を入力してください",
  "validate.host": "有効な IP アドレスまたはホスト名を入力してください",
  "validate.port": "ポートは 1–65535 の整数で指定してください",
  "validate.username": "SSH ユーザー名を入力してください",
  "validate.vncHost": "リモート VNC アドレスを入力してください",
  "validate.keyPath": "秘密鍵ファイルを選択してください",
  "validate.display": "ディスプレイ番号は :0 や :1 の形式で指定してください",
  "missingTool.fallback": "リモートに {tool} がインストールされていません",

  // API Preview Mocks
  "api.previewDataLocation": "ブラウザプレビュー · ディスクには書き込まれません",
  "api.previewHostDetail": "ブラウザプレビュー · ローカルホスト停止中",
  "api.previewStarted": "ポート {port} で起動しました（プレビュー）",
  "api.previewStopped": "ローカルホストを停止しました",
  "api.previewRefreshError":
    "ランダムパスワードで稼働中のみパスワードを更新できます",
  "api.previewInstalled": "{tool} をインストールしました（プレビュー）",
  "api.desktopOnly": "この操作はデスクトップアプリで実行してください",
};

const ko: Record<MessageKey, string> = {
  // Brand & App Shell
  "app.name": "VncDock",
  "app.starting": "시작하는 중…",
  "app.fatalTitle": "로컬 구성을 불러올 수 없습니다",
  "app.retry": "다시 시도",
  "app.previewBanner":
    "브라우저 미리보기 · 연결 및 자격 증명 저장은 데스크톱 앱에서 사용할 수 있습니다",
  "app.desktopOnlyExport": "내보내기는 데스크톱 앱에서만 사용할 수 있습니다",
  "app.desktopOnlyImport": "가져오기는 데스크톱 앱에서만 사용할 수 있습니다",
  "app.exported": "구성을 내보냈습니다",
  "app.imported": "구성을 가져왔습니다",
  "app.saved": "저장되었습니다",
  "app.deleted": "삭제되었습니다",
  "app.settingsSaved": "설정이 저장되었습니다",
  "app.copied": "{text} 복사됨",
  "app.closeToast": "알림 닫기",
  "app.close": "닫기",
  "app.cancel": "취소",
  "app.save": "저장",
  "app.delete": "삭제",
  "app.browse": "찾아보기",
  "app.clear": "지우기",
  "app.defaultGroup": "내 기기",
  "app.ungrouped": "미분류",
  "app.copySuffix": " 사본",
  "app.jsonFilterName": "JSON 구성",
  "app.connectingDetail": "연결 중…",

  // Sidebar & Navigation
  "nav.allMachines": "모든 기기",
  "nav.host": "로컬 호스트",
  "nav.activity": "연결 기록",
  "nav.groups": "그룹",
  "nav.addMachine": "기기 추가",
  "nav.settings": "설정",
  "nav.help": "사용 안내",
  "nav.switchLangTitle": "언어 전환",

  // Topbar
  "topbar.activeCount": "{count}개 연결 중",
  "topbar.viewerReady": "TigerVNC 준비됨",
  "topbar.viewerMissing": "Viewer 미설정",
  "topbar.viewerMissingTitle": "클릭하여 TigerVNC Viewer 설정",

  // Machines View
  "machines.pasteImport": "붙여넣기 가져오기",
  "machines.add": "기기 추가",
  "machines.searchAria": "기기 검색",
  "machines.searchPlaceholder": "이름, 주소 또는 메모 검색…",
  "machines.clearSearchAria": "검색 지우기",
  "machines.import": "가져오기",
  "machines.export": "내보내기",
  "machines.count": "{count}대",
  "machines.emptyTitle": "등록된 원격 기기가 없습니다",
  "machines.addFirst": "첫 번째 기기 추가",
  "machines.noMatch": "일치하는 기기가 없습니다",

  // Machine Card
  "card.manageAria": "{name} 관리",
  "card.edit": "편집",
  "card.duplicate": "복제",
  "card.logs": "로그",
  "card.delete": "삭제",
  "card.copyHostTitle": "클릭하여 주소 복사",
  "card.modeSsh": "SSH + VNC",
  "card.modeDirect": "VNC 직접 연결",
  "card.modeNative": "H.264 네이티브",
  "card.modeSshNative": "SSH + H.264",
  "card.directLabel": "직접",
  "card.connect": "연결",
  "card.disconnect": "연결 해제",
  "card.cancel": "취소",
  "card.editConfig": "설정 수정",
  "card.installTool": "{tool} 설치",
  "card.statusIdle": "연결 안 됨",
  "card.statusError": "오류",
  "card.statusConnected": "연결됨",
  "card.statusConnecting": "연결 중",

  // Delete & Quit Modals
  "delete.title": "{name}을(를) 삭제하시겠습니까?",
  "delete.sub": "로컬 구성과 저장된 자격 증명이 제거됩니다.",
  "quit.title": "VncDock을 종료하시겠습니까?",
  "quit.sub":
    "활성 연결 {count}개가 있습니다. 종료하면 Viewer와 터널이 닫힙니다.",
  "quit.confirm": "연결 해제 후 종료",

  // Paste Import Modal
  "paste.title": "붙여넣기로 기기 가져오기",
  "paste.sub":
    "다른 VncDock '로컬 호스트'에서 복사한 구성, vncdock:// 링크 또는 IP:포트를 지원합니다.",
  "paste.fieldLabel": "구성 내용",
  "paste.placeholder":
    '예: {"vncdock":1,"name":"사무실 PC","os":"windows","mode":"direct","host":"192.168.1.10","vncPort":5900} 또는 192.168.1.10:5900',
  "paste.invalid":
    "형식을 인식할 수 없습니다. VncDock JSON 구성, vncdock:// 링크 또는 IP:포트를 붙여넣으세요.",
  "paste.submit": "분석 후 가져오기",
  "paste.parsedClipboard": "클립보드에서 불러왔습니다. 확인 후 저장하세요",
  "paste.parsed": "구성을 불러왔습니다. 확인 후 저장하세요",
  "paste.defaultMachineName": "원격 기기",

  // Remote Missing Tool Install Modal
  "remoteInstall.title": "원격에 {tool} 설치",
  "remoteInstall.info":
    "SSH로 원격 패키지 관리자(apt / dnf / pacman)를 실행해 설치하고 완료 후 자동으로 다시 연결합니다.",
  "remoteInstall.pwLabel": "원격 SSH / sudo 비밀번호",
  "remoteInstall.pwHintSaved":
    "저장된 SSH 비밀번호가 있습니다. 비워 두면 그대로 사용합니다.",
  "remoteInstall.pwHintEmpty":
    "이번 설치에만 사용되며 별도로 저장되지 않습니다.",
  "remoteInstall.pwPlaceholderSaved": "비워 두면 저장된 SSH 비밀번호 사용",
  "remoteInstall.pwPlaceholderEmpty": "원격 로그인 비밀번호 입력",
  "remoteInstall.pwRequired": "원격 SSH / sudo 비밀번호를 입력하세요",
  "remoteInstall.installing": "설치 중…",
  "remoteInstall.submit": "설치 후 재연결",
  "remoteInstall.success": "원격에 {tool} 설치 완료, 다시 연결 중…",

  // Help Modal
  "help.title": "사용 안내",
  "help.s1Title": "로컬 호스트 및 원격 준비",
  "help.s1Desc":
    "'로컬 호스트'에서 원클릭으로 VNC 호스트를 켤 수 있습니다(기본 8자리 무작위 비밀번호). 원격 Linux는 X11 / Wayland를 자동 감지하고 원클릭 설치를 지원합니다.",
  "help.s2Title": "연결 모드",
  "help.s2Desc":
    "SSH + VNC는 암호화 터널을 자동 구성하며, VNC 직접 연결은 신뢰할 수 있는 LAN 또는 VPN 환경에 적합합니다.",
  "help.s3Title": "첫 연결",
  "help.s3Desc":
    "SSH 모드는 처음 연결 시 호스트 지문을 확인합니다. 비밀번호를 저장하면 다음부터 원클릭으로 연결됩니다.",
  "help.s4Title": "연결 해제",
  "help.s4Desc":
    "Viewer를 닫으면 로컬 터널이 자동으로 정리되며 원격 데스크톱 세션은 유지됩니다.",

  // Editor Modal
  "editor.titleEdit": "기기 편집",
  "editor.titleAdd": "기기 추가",
  "editor.busyNotice": "연결이 진행 중입니다. 수정하기 전에 연결을 해제하세요.",
  "editor.name": "이름",
  "editor.namePlaceholder": "예: 연구실 워크스테이션",
  "editor.group": "그룹",
  "editor.os": "원격 OS",
  "editor.mode": "연결 방식",
  "editor.modeSsh": "SSH 터널 + VNC",
  "editor.modeDirect": "VNC 직접 연결",
  "editor.modeNative": "H.264 직접 연결",
  "editor.modeSshNative": "SSH 터널 + H.264",
  "editor.networkSection": "네트워크 주소",
  "editor.sshHost": "SSH 호스트",
  "editor.vncHost": "VNC 호스트",
  "editor.sshPort": "SSH 포트",
  "editor.vncPort": "VNC 포트",
  "editor.username": "사용자 이름",
  "editor.auth": "인증 방식",
  "editor.authPassword": "비밀번호",
  "editor.authKey": "개인 키",
  "editor.keyPath": "개인 키 파일",
  "editor.keyPathPlaceholder": "개인 키 경로 선택",
  "editor.autoStartTitle": "원격 데스크톱 서비스 자동 시작",
  "editor.autoStartDesc":
    "Linux X11 (x11vnc) 및 Wayland (wayvnc / GNOME / KDE) 자동 지원",
  "editor.forceTcpTitle": "안정 TCP 모드 (높은 패킷 손실 환경)",
  "editor.forceTcpDesc":
    "TCP 타임아웃과 Keepalive 허용 시간을 늘리고 불안정한 회선에서 보수적인 Tight 압축을 사용합니다",
  "editor.credsSection": "로그인 자격 증명 (OS 키링에 저장)",
  "editor.vncAuthLabel": "VNC 인증 방식",
  "editor.vncAuthAuto": "임시 무작위 비밀번호",
  "editor.vncAuthFixed": "고정 VNC 비밀번호",
  "editor.keyPassphrase": "키 암호(선택)",
  "editor.sshPassword": "SSH 비밀번호",
  "editor.savedPlaceholder": "저장됨 (비워 두면 유지)",
  "editor.keyPassphrasePlaceholder": "없으면 비워 두세요",
  "editor.sshPasswordPlaceholder": "저장하면 원클릭 연결 가능",
  "editor.vncPassword": "VNC 비밀번호",
  "editor.vncTruncatedHint":
    "VNC 프로토콜은 최대 8자리 ASCII만 지원하여 자동으로 잘렸습니다.",
  "editor.vncEmptyHint": "비워 두면 연결 시 Viewer에서 직접 입력합니다",
  "editor.vncPasswordPlaceholder": "1–8자리 ASCII",
  "editor.note": "메모",
  "editor.optional": "선택",
  "editor.advanced": "고급 옵션",
  "editor.remoteVncHost": "원격 VNC 바인드 주소",
  "editor.remoteVncPort": "원격 VNC 포트",
  "editor.fallbackDisplay": "예비 DISPLAY",
  "editor.fallbackXauth": "예비 Xauthority",
  "editor.autoDetectPlaceholder": "비워 두면 자동 감지",
  "editor.remotePasswordFile": "원격 VNC 비밀번호 파일",
  "editor.customViewer": "전용 Viewer 경로",
  "editor.customViewerHint": "비워 두면 전역 설정을 사용합니다.",
  "editor.clearAllCreds": "저장된 비밀번호 삭제",
  "editor.clearAllCredsDone": "저장된 비밀번호가 삭제되었습니다",
  "editor.resetHostTrust": "호스트 신뢰 초기화",
  "editor.resetHostTrustDone": "호스트 지문 신뢰가 초기화되었습니다",
  "editor.clearedSsh": "SSH 비밀번호가 삭제되었습니다",
  "editor.clearedVnc": "VNC 비밀번호가 삭제되었습니다",
  "editor.tabBasic": "기본 설정",
  "editor.tabDisplay": "화면 설정",
  "editor.displayDpiLabel": "배율 모드 (DPI)",
  "editor.displayDpiNative": "100% 원본 픽셀 (기본값)",
  "editor.displayDpiSystem": "시스템 배율 따름",
  "editor.displayDpiHint":
    "고해상도 화면 흐림을 방지합니다 (Windows에서 고 DPI 인식 자동 활성화).",
  "editor.displayEncodingLabel": "화면 인코딩",
  "editor.displayEncodingAuto": "자동 (기본값)",
  "editor.displayCompressLabel": "압축 수준 (0–9)",
  "editor.displayQualityLabel": "화질 수준 (0–9)",
  "editor.displayEncodingAutoHint":
    "자동 인코딩이 활성화되어 있습니다. 수동 인코딩 선택 시 압축 및 화질 수준이 적용됩니다.",
  "editor.displayRemoteResizeTitle": "원격 창 해상도 자동 조정 허용",
  "editor.displayRemoteResizeDesc":
    "Viewer 창 크기를 조절하면 원격 데스크톱 해상도도 함께 조정합니다.",
  "editor.displayViewOnlyTitle": "보기 전용 모드",
  "editor.displayViewOnlyDesc":
    "화면만 시청하며 마우스 및 키보드 입력을 전송하지 않습니다.",
  "editor.displayFullScreenTitle": "전체 화면으로 시작",
  "editor.displayFullScreenDesc":
    "연결 시 전체 화면으로 Viewer를 엽니다 (F8 키로 메뉴 호출).",
  "editor.displayReset": "기본값 복원",

  // Connect Modal
  "connect.titleFingerprint": "SSH 호스트 지문 확인",
  "connect.titleConnect": "{name}에 연결",
  "connect.desktopOnly": "연결은 데스크톱 앱에서 실행하세요",
  "connect.fingerprintHint":
    "확인 후 저장하세요. 이후 지문이 변경되면 연결이 자동으로 차단됩니다.",
  "connect.useSavedTitle": "저장된 자격 증명 사용",
  "connect.useSavedPlaceholder": "비워 두면 저장된 자격 증명 사용",
  "connect.enterSshPlaceholder": "SSH 비밀번호 입력",
  "connect.vncOptionalLabel": "VNC 비밀번호(선택)",
  "connect.vncTruncatedHint":
    "VNC는 최대 8자리 ASCII만 지원하여 8자리로 잘렸습니다.",
  "connect.vncManualHint": "비워 두면 Viewer에서 직접 입력합니다.",
  "connect.useSavedPwPlaceholder": "비워 두면 저장된 비밀번호 사용",
  "connect.remember": "입력한 비밀번호 저장",
  "connect.trustAndContinue": "신뢰하고 계속",
  "connect.checking": "확인 중…",
  "connect.verifyHost": "호스트 확인",
  "connect.submit": "연결",

  // Settings Modal
  "settings.title": "앱 설정",
  "settings.language": "표시 언어",
  "settings.langAuto": "시스템 기본값",
  "settings.langZh": "简体中文",
  "settings.langEn": "English",
  "settings.langJa": "日本語",
  "settings.langKo": "한국어",
  "settings.viewerPath": "TigerVNC Viewer 경로",
  "settings.viewerPlaceholder": "vncviewer 실행 파일 선택",
  "settings.autoDetect": "자동 찾기",
  "settings.viewerNotFound":
    "TigerVNC Viewer를 자동으로 찾지 못했습니다. 직접 선택하세요.",
  "settings.dataDir": "로컬 구성 폴더",

  // Activity View
  "activity.empty": "연결 기록이 없습니다",
  "activity.back": "기기 목록으로 돌아가기",
  "activity.deletedMachine": "삭제된 기기",

  // Host View
  "host.unknownOs": "알 수 없는 OS",
  "host.portInvalid": "포트는 1–65535 사이의 정수여야 합니다",
  "host.fixedPwRequired":
    "고정 비밀번호를 사용하려면 1–8자리 VNC 비밀번호를 입력하세요",
  "host.configSaved": "호스트 설정이 저장되었습니다",
  "host.stopped": "로컬 호스트가 중지되었습니다",
  "host.started": "로컬 호스트가 시작되었습니다",
  "host.macRunning": "화면 공유가 실행 중입니다",
  "host.macStopped": "화면 공유 서비스가 감지되지 않았습니다",
  "host.pwRefreshed": "무작위 비밀번호를 새로고침했습니다",
  "host.pwCopied": "무작위 비밀번호가 복사되었습니다",
  "host.shareCopied":
    "연결 구성을 복사했습니다. 다른 VncDock에서 '붙여넣기 가져오기'로 추가하세요",
  "host.sudoRequired": "현재 사용자의 시스템 로그인 비밀번호(sudo)를 입력하세요",
  "host.installedTool": "{tool} 설치 완료",
  "host.runningTitle": "로컬 호스트 실행 중",
  "host.stoppedTitle": "로컬 호스트 중지됨",
  "host.listeningPort": "수신 :{port}",
  "host.stoppedBadge": "중지됨",
  "host.detecting": "로컬 환경 감지 중…",
  "host.checkStatus": "상태 확인",
  "host.stopBtn": "호스트 중지",
  "host.startBtn": "호스트 시작",
  "host.randomPwLabel": "이번 세션 무작위 비밀번호",
  "host.copy": "복사",
  "host.refresh": "새로고침",
  "host.missingTitle": "{tool}을(를) 찾을 수 없습니다",
  "host.missingLinuxDesc":
    "현재 Linux 데스크톱 환경에서 화면을 공유하려면 {tool}이(가) 필요합니다.",
  "host.missingWinDesc":
    "TigerVNC / TightVNC Server를 설치하거나 아래에서 서버 경로를 직접 지정하세요.",
  "host.installBtn": "{tool} 설치",
  "host.macGuideTitle": "macOS 기본 화면 공유 활성화 방법",
  "host.macStep1":
    "'시스템 설정' → '일반' → '공유'에서 '화면 공유'를 켭니다.",
  "host.macStep2":
    "오른쪽 정보 아이콘 → '컴퓨터 설정'에서 'VNC 뷰어가 암호를 사용하여 화면을 제어할 수 있음'을 선택하고 비밀번호를 설정합니다.",
  "host.macStep3":
    "완료 후 위 '상태 확인'을 눌러 포트 {port}이(가) 열려 있는지 확인합니다.",
  "host.serviceConfigTitle": "서비스 구성",
  "host.serviceConfigSub": "기본적으로 시작할 때마다 8자리 무작위 비밀번호 생성",
  "host.portLabel": "수신 포트",
  "host.portHint": "기본값 5900. 변경 후 다시 시작해야 적용됩니다.",
  "host.protocolLabel": "전송 프로토콜",
  "host.protocolH264": "H.264 네이티브 스트림 (권장)",
  "host.protocolVnc": "호환 VNC",
  "host.protocolHint":
    "H.264 네이티브는 저지연 고화질을 제공하며, 호환 VNC는 기존 VNC 클라이언트와 호환됩니다.",
  "stream.connecting": "비디오 스트림에 연결 중…",
  "stream.waitingFrame": "연결됨, 첫 프레임 대기 중…",
  "stream.noWebCodecs":
    "현재 환경에서 WebCodecs VideoDecoder를 지원하지 않아 H.264 영상을 디코딩할 수 없습니다.",
  "stream.disconnected": "스트림 연결이 종료되었습니다",
  "stream.scaleNative": "100%",
  "stream.scaleFit": "창에 맞춤",
  "stream.fullscreen": "전체 화면",
  "stream.exitFullscreen": "전체 화면 종료",
  "stream.refreshFrame": "화면 새로고침",
  "stream.syncClipboard": "클립보드 동기화",
  "stream.disconnect": "연결 해제",
  "stream.viewOnlyBadge": "보기 전용",
  "host.serverPathLabel": "VNC Server 경로(선택)",
  "host.serverPathHint": "비워 두면 내장 또는 시스템에 설치된 서버를 자동 감지합니다.",
  "host.serverPathPlaceholder": "자동 감지",
  "host.useFixedPwTitle": "고정 비밀번호 사용",
  "host.useFixedPwDesc":
    "끄면 시작할 때마다 8자리 무작위 비밀번호가 생성되며, 켜면 OS 키링에 저장된 고정 비밀번호를 사용합니다.",
  "host.fixedPwLabel": "고정 VNC 비밀번호",
  "host.fixedPwHint": "1–8자리 ASCII 문자, OS 키링에 안전하게 저장됩니다.",
  "host.fixedPwPlaceholder": "1–8자리 ASCII 입력",
  "host.stopToEdit": "포트 및 비밀번호 모드는 중지 후 수정할 수 있습니다",
  "host.saveConfigBtn": "설정 저장",
  "host.shareTitle": "빠른 연결 구성 공유",
  "host.shareSub":
    "구성을 복사해 다른 기기의 VncDock에서 '붙여넣기 가져오기'로 추가하세요",
  "host.shareHostLabel": "호스트 주소(선택)",
  "host.shareHostHint":
    "LAN IP 또는 VPN IP를 입력하거나 비워 두면 템플릿이 복사됩니다.",
  "host.shareHostPlaceholder": "예: 192.168.1.10 또는 100.x.y.z",
  "host.shareNameLabel": "표시 이름(선택)",
  "host.shareNameHint": "가져오기 후 기기 이름으로 사용됩니다.",
  "host.shareNamePlaceholder": "예: 사무실 데스크톱",
  "host.sharePortPreview": "포트 :{port}",
  "host.copyShareBtn": "연결 구성 복사",
  "host.installModalTitle": "{tool} 설치",
  "host.installModalSub":
    "시스템 패키지 관리자(apt / dnf / pacman)로 자동 설치합니다.",
  "host.sudoLabel": "로컬 로그인 비밀번호(sudo)",
  "host.sudoHint": "설치 명령 실행에만 사용되며 저장되지 않습니다.",
  "host.sudoPlaceholder": "로그인 비밀번호 입력",
  "host.installingBtn": "설치 중…",
  "host.startInstallBtn": "설치 시작",
  "host.defaultShareName": "로컬 데스크톱",

  // Validation (model.ts)
  "validate.name": "기기 이름을 입력하세요",
  "validate.host": "유효한 IP 주소 또는 호스트 이름을 입력하세요",
  "validate.port": "포트는 1–65535 사이의 정수여야 합니다",
  "validate.username": "SSH 사용자 이름을 입력하세요",
  "validate.vncHost": "원격 VNC 주소를 입력하세요",
  "validate.keyPath": "개인 키 파일을 선택하세요",
  "validate.display": "디스플레이 형식은 :0 또는 :1이어야 합니다",
  "missingTool.fallback": "원격 호스트에 {tool}이(가) 설치되어 있지 않습니다",

  // API Preview Mocks
  "api.previewDataLocation": "브라우저 미리보기 · 디스크에 기록되지 않습니다",
  "api.previewHostDetail": "브라우저 미리보기 · 로컬 호스트 중지됨",
  "api.previewStarted": "포트 {port}에서 시작됨 (미리보기)",
  "api.previewStopped": "로컬 호스트가 중지되었습니다",
  "api.previewRefreshError":
    "무작위 비밀번호로 실행 중일 때만 비밀번호를 새로고침할 수 있습니다",
  "api.previewInstalled": "{tool} 설치됨 (미리보기)",
  "api.desktopOnly": "이 작업은 데스크톱 앱에서 실행하세요",
};

export const dictionaries: Record<Lang, Record<MessageKey, string>> = {
  zh,
  en,
  ja,
  ko,
};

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
