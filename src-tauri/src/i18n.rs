use std::sync::atomic::{AtomicU8, Ordering};

const LANG_ZH: u8 = 0;
const LANG_EN: u8 = 1;
const LANG_JA: u8 = 2;
const LANG_KO: u8 = 3;

static CURRENT_LANG: AtomicU8 = AtomicU8::new(LANG_ZH);

pub fn is_valid_setting_lang(lang: &str) -> bool {
    matches!(lang, "" | "zh" | "en" | "ja" | "ko")
}

pub fn set_lang(lang: &str) {
    let code = match lang.trim().to_ascii_lowercase().as_str() {
        "zh" => LANG_ZH,
        "en" => LANG_EN,
        "ja" => LANG_JA,
        "ko" => LANG_KO,
        _ => return,
    };
    CURRENT_LANG.store(code, Ordering::Relaxed);
}

pub fn current_lang() -> &'static str {
    match CURRENT_LANG.load(Ordering::Relaxed) {
        LANG_EN => "en",
        LANG_JA => "ja",
        LANG_KO => "ko",
        _ => "zh",
    }
}

pub fn tr(zh: &'static str, en: &'static str, ja: &'static str, ko: &'static str) -> &'static str {
    match CURRENT_LANG.load(Ordering::Relaxed) {
        LANG_EN => en,
        LANG_JA => ja,
        LANG_KO => ko,
        _ => zh,
    }
}

pub fn t(key: &str) -> &'static str {
    match key {
        // model.rs
        "invalid_machine_id" => tr(
            "无效的机器 ID",
            "Invalid machine ID",
            "無効なマシン ID です",
            "유효하지 않은 머신 ID입니다",
        ),
        "invalid_machine_name" => tr(
            "请填写机器名称（最多 200 字节）",
            "Please enter a machine name (max 200 bytes)",
            "マシン名を入力してください（最大 200 バイト）",
            "머신 이름을 입력하세요 (최대 200바이트)",
        ),
        "invalid_host" => tr(
            "无效的主机地址",
            "Invalid host address",
            "無効なホストアドレスです",
            "유효하지 않은 호스트 주소입니다",
        ),
        "port_zero" => tr(
            "端口不能为 0",
            "Port cannot be 0",
            "ポートは 0 にできません",
            "포트는 0일 수 없습니다",
        ),
        "unsupported_mode" => tr(
            "不支持的连接方式",
            "Unsupported connection mode",
            "サポートされていない接続方式です",
            "지원하지 않는 연결 방식입니다",
        ),
        "ssh_user_vnc_required" => tr(
            "SSH 用户名和 VNC 地址不能为空",
            "SSH username and VNC address are required",
            "SSH ユーザー名と VNC アドレスは必須です",
            "SSH 사용자 이름과 VNC 주소는 필수입니다",
        ),
        "unsupported_auth" => tr(
            "不支持的认证方式",
            "Unsupported authentication method",
            "サポートされていない認証方式です",
            "지원하지 않는 인증 방식입니다",
        ),
        "unsupported_vnc_auth" => tr(
            "不支持的 VNC 认证方式",
            "Unsupported VNC authentication mode",
            "サポートされていない VNC 認証方式です",
            "지원하지 않는 VNC 인증 방식입니다",
        ),
        "key_path_required" => tr(
            "请选择私钥文件",
            "Please select a private key file",
            "秘密鍵ファイルを選択してください",
            "개인 키 파일을 선택하세요",
        ),
        "invalid_display" => tr(
            "显示号格式应为 :0",
            "Display format should be like :0",
            "ディスプレイ番号は :0 の形式で指定してください",
            "디스플레이 형식은 :0 형태여야 합니다",
        ),
        "field_too_long" => tr(
            "配置字段过长或含有无效字符",
            "Configuration field is too long or contains invalid characters",
            "設定項目が長すぎるか、無効な文字が含まれています",
            "설정 필드가 너무 길거나 잘못된 문자가 포함되어 있습니다",
        ),
        "host_port_zero" => tr(
            "被控端口不能为 0",
            "Host port cannot be 0",
            "ホストポートは 0 にできません",
            "호스트 포트는 0일 수 없습니다",
        ),
        "server_path_invalid" => tr(
            "VNC 服务端路径过长或含有无效字符",
            "VNC server path is too long or contains invalid characters",
            "VNC サーバーのパスが長すぎるか、無効な文字が含まれています",
            "VNC 서버 경로가 너무 길거나 잘못된 문자가 포함되어 있습니다",
        ),
        "invalid_dpi_scale_mode" => tr(
            "不支持的 DPI 缩放模式",
            "Unsupported DPI scaling mode",
            "サポートされていない DPI スケーリングモードです",
            "지원하지 않는 DPI 배율 모드입니다",
        ),
        "invalid_encoding" => tr(
            "不支持的画面编码方式",
            "Unsupported VNC encoding",
            "サポートされていない VNC エンコーディングです",
            "지원하지 않는 VNC 인코딩 방식입니다",
        ),
        "invalid_compression_quality" => tr(
            "压缩级别和画质级别必须在 0–9 之间",
            "Compression and quality levels must be between 0 and 9",
            "圧縮レベルと画質レベルは 0〜9 の範囲で指定してください",
            "압축 및 화질 수준은 0–9 사이여야 합니다",
        ),

        // store.rs
        "viewer_not_found" => tr(
            "找不到 TigerVNC Viewer，请在设置中选择程序文件",
            "TigerVNC Viewer not found. Please select the viewer executable in Settings.",
            "TigerVNC Viewer が見つかりません。設定から実行ファイルを選択してください。",
            "TigerVNC Viewer를 찾을 수 없습니다. 설정에서 실행 파일을 선택하세요.",
        ),
        "server_not_found" => tr(
            "找不到指定的 VNC 服务端程序，请检查路径",
            "Specified VNC server executable not found. Please check the path.",
            "指定された VNC サーバーが見つかりません。パスを確認してください。",
            "지정한 VNC 서버 프로그램을 찾을 수 없습니다. 경로를 확인하세요.",
        ),
        "config_dir_err" => tr(
            "无法创建配置目录：{e}",
            "Failed to create config directory: {e}",
            "設定ディレクトリを作成できません：{e}",
            "설정 디렉터리를 생성할 수 없습니다: {e}",
        ),
        "config_read_err" => tr(
            "无法读取配置：{e}",
            "Failed to read config: {e}",
            "設定を読み込めません：{e}",
            "설정을 읽을 수 없습니다: {e}",
        ),
        "config_too_large" => tr(
            "配置文件过大",
            "Configuration file is too large",
            "設定ファイルが大きすぎます",
            "설정 파일이 너무 큽니다",
        ),
        "config_parse_err" => tr(
            "配置文件格式错误：{e}",
            "Invalid configuration file format: {e}",
            "設定ファイルの形式が正しくありません：{e}",
            "설정 파일 형식이 올바르지 않습니다: {e}",
        ),
        "config_version_err" => tr(
            "不支持的配置版本",
            "Unsupported configuration version",
            "サポートされていない設定バージョンです",
            "지원하지 않는 설정 버전입니다",
        ),
        "too_many_machines" => tr(
            "最多支持 500 台机器",
            "Up to 500 machines are supported",
            "最大 500 台のマシンまでサポートされます",
            "최대 500대의 머신까지 지원합니다",
        ),
        "duplicate_machine_id" => tr(
            "机器 ID 重复",
            "Duplicate machine ID",
            "マシン ID が重複しています",
            "머신 ID가 중복되었습니다",
        ),
        "config_save_err" => tr(
            "保存配置失败：{e}",
            "Failed to save config: {e}",
            "設定の保存に失敗しました：{e}",
            "설정 저장에 실패했습니다: {e}",
        ),
        "keyring_unavailable" => tr(
            "凭据库不可用：{e}",
            "OS credential store unavailable: {e}",
            "資格情報ストアを利用できません：{e}",
            "시스템 자격 증명 저장소를 사용할 수 없습니다: {e}",
        ),
        "keyring_read_err" => tr(
            "无法读取系统凭据：{e}",
            "Failed to read OS credential: {e}",
            "システム資格情報を読み込めません：{e}",
            "시스템 자격 증명을 읽을 수 없습니다: {e}",
        ),
        "keyring_save_err" => tr(
            "无法保存到系统凭据库：{e}",
            "Failed to save to OS credential store: {e}",
            "システム資格情報ストアに保存できません：{e}",
            "시스템 자격 증명 저장소에 저장할 수 없습니다: {e}",
        ),

        // vnc.rs
        "vnc_pw_format" => tr(
            "自动填写 VNC 密码支持 1–8 位 ASCII 字符；也可留空，在 Viewer 中输入",
            "Auto-filled VNC password must be 1–8 ASCII characters (or leave blank to enter in Viewer)",
            "自動入力 VNC パスワードは 1〜8 文字の ASCII である必要があります（空欄にして Viewer で入力も可）",
            "자동 입력 VNC 비밀번호는 1–8자 ASCII여야 합니다 (비워 두고 Viewer에서 입력 가능)",
        ),
        "vnc_pw_format_short" => tr(
            "VNC 密码支持 1–8 位 ASCII 字符",
            "VNC password must be 1–8 ASCII characters",
            "VNC パスワードは 1〜8 文字の ASCII である必要があります",
            "VNC 비밀번호는 1–8자 ASCII여야 합니다",
        ),
        "vnc_no_response" => tr(
            "VNC 端口没有响应，请检查远端服务",
            "VNC port did not respond. Please check the remote service.",
            "VNC ポートから応答がありません。リモートサービスを確認してください。",
            "VNC 포트 응답이 없습니다. 원격 서비스를 확인하세요.",
        ),
        "vnc_read_err" => tr(
            "读取 VNC 响应失败：{e}",
            "Failed to read VNC response: {e}",
            "VNC 応答の読み取りに失敗しました：{e}",
            "VNC 응답 읽기에 실패했습니다: {e}",
        ),
        "vnc_not_rfb" => tr(
            "目标端口不是 VNC 服务",
            "Target port is not a VNC service",
            "対象ポートは VNC サービスではありません",
            "대상 포트가 VNC 서비스가 아닙니다",
        ),
        "vnc_handshake_timeout" => tr(
            "VNC 握手超时",
            "VNC handshake timed out",
            "VNC ハンドシェイクがタイムアウトしました",
            "VNC 핸드셰이크 시간이 초과되었습니다",
        ),
        "vnc_handshake_err" => tr(
            "VNC 握手失败：{e}",
            "VNC handshake failed: {e}",
            "VNC ハンドシェイクに失敗しました：{e}",
            "VNC 핸드셰이크에 실패했습니다: {e}",
        ),
        "vnc_auth_timeout" => tr(
            "VNC 认证握手超时",
            "VNC authentication handshake timed out",
            "VNC 認証ハンドシェイクがタイムアウトしました",
            "VNC 인증 핸드셰이크 시간이 초과되었습니다",
        ),
        "vnc_auth_rejected" => tr(
            "VNC 服务器拒绝连接",
            "VNC server rejected the connection",
            "VNC サーバーが接続を拒否しました",
            "VNC 서버가 연결을 거부했습니다",
        ),
        "vnc_auth_failed" => tr(
            "VNC 认证失败",
            "VNC authentication failed",
            "VNC 認証に失敗しました",
            "VNC 인증에 실패했습니다",
        ),
        "vnc_wrong_password" => tr(
            "VNC 密码错误，请检查配置后重试",
            "Incorrect VNC password. Please check your configuration and try again.",
            "VNC パスワードが正しくありません。設定を確認して再試行してください。",
            "VNC 비밀번호가 올바르지 않습니다. 설정을 확인하고 다시 시도하세요.",
        ),

        // connection.rs
        "ssh_timeout" => tr(
            "SSH 连接超时，请检查网络 / VPN",
            "SSH connection timed out. Please check your network or VPN.",
            "SSH 接続がタイムアウトしました。ネットワークまたは VPN を確認してください。",
            "SSH 연결 시간이 초과되었습니다. 네트워크 또는 VPN을 확인하세요.",
        ),
        "ssh_handshake_err" => tr(
            "SSH 握手失败：{e}",
            "SSH handshake failed: {e}",
            "SSH ハンドシェイクに失敗しました：{e}",
            "SSH 핸드셰이크에 실패했습니다: {e}",
        ),
        "ssh_no_host_key" => tr(
            "服务器没有提供主机密钥",
            "Server did not provide a host key",
            "サーバーからホスト鍵が提供されませんでした",
            "서버가 호스트 키를 제공하지 않았습니다",
        ),
        "ssh_host_key_changed" => tr(
            "SSH 主机指纹已改变，已阻止认证。当前指纹：{actual}。请核实服务器身份后，在编辑面板重置信任。",
            "SSH host fingerprint has changed; authentication blocked. Current fingerprint: {actual}. Verify the server identity and reset trust in the editor.",
            "SSH ホストのフィンガープリントが変更されたため認証をブロックしました。現在のフィンガープリント：{actual}。サーバーを確認後、編集画面で信頼をリセットしてください。",
            "SSH 호스트 지문이 변경되어 인증을 차단했습니다. 현재 지문: {actual}. 서버를 확인한 후 편집 화면에서 신뢰를 재설정하세요.",
        ),
        "ssh_connect_err" => tr(
            "SSH 连接失败：{e}",
            "SSH connection failed: {e}",
            "SSH 接続に失敗しました：{e}",
            "SSH 연결에 실패했습니다: {e}",
        ),
        "ssh_key_load_err" => tr(
            "无法读取私钥，请检查文件格式或私钥口令",
            "Failed to load private key. Check the key format or passphrase.",
            "秘密鍵を読み込めません。ファイル形式またはパスフレーズを確認してください。",
            "개인 키를 읽을 수 없습니다. 파일 형식이나 암호를 확인하세요.",
        ),
        "ssh_auth_timeout" => tr(
            "SSH 认证超时",
            "SSH authentication timed out",
            "SSH 認証がタイムアウトしました",
            "SSH 인증 시간이 초과되었습니다",
        ),
        "ssh_auth_err" => tr(
            "SSH 认证失败：{e}",
            "SSH authentication failed: {e}",
            "SSH 認証に失敗しました：{e}",
            "SSH 인증에 실패했습니다: {e}",
        ),
        "ssh_auth_failed" => tr(
            "SSH 认证失败，请检查用户名和密码 / 私钥。本版暂不支持交互式多因素认证。",
            "SSH authentication failed. Check username, password, or private key. Interactive MFA is not supported.",
            "SSH 認証に失敗しました。ユーザー名とパスワード／秘密鍵を確認してください（対話型 MFA は未対応）。",
            "SSH 인증에 실패했습니다. 사용자 이름과 비밀번호/개인 키를 확인하세요 (대화형 MFA 미지원).",
        ),
        "install_unsupported_tool" => tr(
            "不支持自动安装的组件：{tool}",
            "Unsupported tool for auto-install: {tool}",
            "自動インストール非対応のツールです：{tool}",
            "자동 설치를 지원하지 않는 도구입니다: {tool}",
        ),
        "install_need_sudo_pw" => tr(
            "请输入远端 SSH / sudo 密码以执行自动安装",
            "Please enter the remote SSH / sudo password to install",
            "自動インストールを実行するにはリモート SSH / sudo パスワードを入力してください",
            "자동 설치를 실행하려면 원격 SSH / sudo 비밀번호를 입력하세요",
        ),
        "install_remote_ok" => tr(
            "已在远端成功安装 {tool}",
            "Successfully installed {tool} on remote host",
            "リモートホストに {tool} をインストールしました",
            "원격 호스트에 {tool}을(를) 설치했습니다",
        ),
        "remote_start_err" => tr(
            "启动远端桌面共享失败",
            "Failed to start remote desktop sharing",
            "リモートデスクトップ共有の起動に失敗しました",
            "원격 데스크톱 공유 시작에 실패했습니다",
        ),
        "remote_install_err" => tr(
            "远端安装 {tool} 失败",
            "Failed to install {tool} on remote host",
            "リモートへの {tool} のインストールに失敗しました",
            "원격 {tool} 설치에 실패했습니다",
        ),
        "vnc_port_timeout" => tr(
            "VNC 端口连接超时",
            "Connection to VNC port timed out",
            "VNC ポートへの接続がタイムアウトしました",
            "VNC 포트 연결 시간이 초과되었습니다",
        ),
        "vnc_port_unreachable" => tr(
            "无法连接远端 VNC 端口",
            "Unable to reach remote VNC port",
            "リモートの VNC ポートに接続できません",
            "원격 VNC 포트에 연결할 수 없습니다",
        ),
        "session_cancelled" => tr(
            "已取消连接",
            "Connection cancelled",
            "接続をキャンセルしました",
            "연결이 취소되었습니다",
        ),
        "session_disconnected" => tr(
            "已断开；远端桌面继续运行",
            "Disconnected; remote desktop keeps running",
            "切断しました（リモートデスクトップは継続中）",
            "연결 해제됨 (원격 데스크톱은 계속 실행 중)",
        ),
        "viewer_closed" => tr(
            "Viewer 已关闭，隧道已释放",
            "Viewer closed; tunnel released",
            "Viewer を閉じました。トンネルを解放しました",
            "Viewer가 종료되어 터널을 해제했습니다",
        ),
        "viewer_exited" => tr(
            "Viewer 已退出（{status}）。请检查 VNC 密码或 Viewer 提示。",
            "Viewer exited ({status}). Check VNC password or viewer message.",
            "Viewer が終了しました（{status}）。VNC パスワードまたは表示を確認してください。",
            "Viewer가 종료되었습니다 ({status}). VNC 비밀번호 또는 메시지를 확인하세요.",
        ),
        "viewer_proc_err" => tr(
            "Viewer 进程异常：{e}",
            "Viewer process error: {e}",
            "Viewer プロセスエラー：{e}",
            "Viewer 프로세스 오류: {e}",
        ),
        "ssh_dropped" => tr(
            "SSH 连接已中断，请检查网络后重新连接",
            "SSH connection lost. Check your network and reconnect.",
            "SSH 接続が切断されました。ネットワークを確認して再接続してください。",
            "SSH 연결이 끊어졌습니다. 네트워크를 확인하고 다시 연결하세요.",
        ),
        "tunnel_err" => tr(
            "本地隧道异常：{e}",
            "Local tunnel error: {e}",
            "ローカルトンネルエラー：{e}",
            "로컬 터널 오류: {e}",
        ),
        "phase_authenticating" => tr(
            "正在验证 SSH 身份…",
            "Authenticating SSH…",
            "SSH 認証中…",
            "SSH 인증 중…",
        ),
        "phase_checking_desktop" => tr(
            "SSH 已登录，正在检查远端桌面…",
            "SSH connected, checking remote desktop…",
            "SSH 接続済み、リモートデスクトップを確認中…",
            "SSH 연결됨, 원격 데스크톱 확인 중…",
        ),
        "phase_starting_ephemeral" => tr(
            "正在启动临时桌面共享…",
            "Starting temporary desktop sharing…",
            "一時的なデスクトップ共有を起動中…",
            "임시 데스크톱 공유 시작 중…",
        ),
        "phase_starting_x11" => tr(
            "正在后台启动现有桌面共享…",
            "Starting remote desktop sharing in background…",
            "リモートデスクトップ共有をバックグラウンドで起動中…",
            "백그라운드에서 원격 데스크톱 공유 시작 중…",
        ),
        "phase_checking_vnc" => tr(
            "正在验证 VNC 服务…",
            "Checking VNC service…",
            "VNC サービスを確認中…",
            "VNC 서비스 확인 중…",
        ),
        "phase_connecting" => tr(
            "正在连接…",
            "Connecting…",
            "接続中…",
            "연결 중…",
        ),
        "phase_installing_remote" => tr(
            "正在远端安装 {tool}…",
            "Installing {tool} on remote host…",
            "リモートに {tool} をインストール中…",
            "원격 호스트에 {tool} 설치 중…",
        ),
        "phase_viewer_ready" => tr(
            "隧道就绪 · TigerVNC 已打开",
            "Tunnel ready · TigerVNC opened",
            "トンネル準備完了・TigerVNC を起動しました",
            "터널 준비 완료 · TigerVNC 실행됨",
        ),
        "phase_viewer_manual_auth" => tr(
            "TigerVNC 已打开 · 请在 Viewer 中完成认证",
            "TigerVNC opened · Complete authentication in Viewer",
            "TigerVNC を起動しました・Viewer で認証を完了してください",
            "TigerVNC 실행됨 · Viewer에서 인증을 완료하세요",
        ),
        "pin_required" => tr(
            "请先确认 SSH 主机指纹",
            "Please verify the SSH host fingerprint first",
            "先に SSH ホストのフィンガープリントを確認してください",
            "먼저 SSH 호스트 지문을 확인하세요",
        ),
        "autostart_local_only" => tr(
            "自动启动仅支持 SSH 机器本身的 VNC 服务",
            "Auto-start is only supported for VNC running on the SSH host itself",
            "自動起動は SSH ホスト自身の VNC サービスでのみ利用できます",
            "자동 시작은 SSH 호스트 자체의 VNC 서비스에서만 지원됩니다",
        ),
        "port_occupied" => tr(
            "端口 {port} 已被其他 VNC 服务占用，请切换为固定密码模式或更改端口",
            "Port {port} is already in use by another VNC service. Switch to fixed password mode or change the port.",
            "ポート {port} は別の VNC サービスで使用中です。固定パスワードモードに切り替えるかポートを変更してください。",
            "포트 {port}이(가) 다른 VNC 서비스에서 사용 중입니다. 고정 비밀번호 모드로 전환하거나 포트를 변경하세요.",
        ),
        "vnc_not_ready" => tr(
            "远端 VNC 服务启动后仍未就绪（{detail}）；请检查图形会话及 journalctl --user -u vncdock-vnc-{port}",
            "Remote VNC service not ready after start ({detail}). Check the graphical session and journalctl --user -u vncdock-vnc-{port}",
            "起動後もリモート VNC サービスが準備できていません（{detail}）。セッションと journalctl --user -u vncdock-vnc-{port} を確認してください",
            "시작 후에도 원격 VNC 서비스가 준비되지 않았습니다 ({detail}). 그래픽 세션과 journalctl --user -u vncdock-vnc-{port}를 확인하세요",
        ),
        "vnc_direct_timeout" => tr(
            "VNC 连接超时",
            "VNC connection timed out",
            "VNC 接続がタイムアウトしました",
            "VNC 연결 시간이 초과되었습니다",
        ),
        "vnc_direct_err" => tr(
            "无法连接 VNC：{e}",
            "Failed to connect to VNC: {e}",
            "VNC に接続できません：{e}",
            "VNC에 연결할 수 없습니다: {e}",
        ),
        "viewer_spawn_err" => tr(
            "无法启动 TigerVNC：{e}",
            "Failed to launch TigerVNC: {e}",
            "TigerVNC を起動できません：{e}",
            "TigerVNC를 실행할 수 없습니다: {e}",
        ),
        "start_or_enable_autostart" => tr(
            "{detail}；请启动 VNC 服务，或启用自动启动",
            "{detail}. Start the VNC server or enable auto-start.",
            "{detail}。VNC サービスを起動するか、自動起動を有効にしてください。",
            "{detail}. VNC 서비스를 시작하거나 자동 시작을 활성화하세요.",
        ),

        // host.rs
        "host_need_fixed_pw" => tr(
            "请先设置并保存固定密码，或切换为随机密码模式",
            "Please set and save a fixed password first, or switch to random password mode",
            "先に固定パスワードを設定して保存するか、ランダムパスワードモードに切り替えてください",
            "먼저 고정 비밀번호를 설정하고 저장하거나 랜덤 비밀번호 모드로 전환하세요",
        ),
        "host_win_detected" => tr(
            "已检测到 {backend} 服务端，可随时开启本机被控",
            "{backend} server detected. Ready to start local hosting.",
            "{backend} サーバーを検出しました。いつでもホストを開始できます。",
            "{backend} 서버가 감지되었습니다. 로컬 호스트를 시작할 수 있습니다.",
        ),
        "host_win_missing" => tr(
            "未检测到本机 VNC 服务端（TigerVNC / TightVNC），请在下方指定程序路径或使用便携版内置组件",
            "No local VNC server (TigerVNC / TightVNC) detected. Specify a server path below or use a bundled build.",
            "ローカル VNC サーバー（TigerVNC / TightVNC）が見つかりません。下でパスを指定するか同梱版を使用してください。",
            "로컬 VNC 서버(TigerVNC / TightVNC)를 찾지 못했습니다. 아래에서 경로를 지정하거나 내장 빌드를 사용하세요.",
        ),
        "host_custom_server" => tr(
            "使用自定义服务端程序（{desktop}）",
            "Using custom server binary ({desktop})",
            "カスタムサーバーを使用中（{desktop}）",
            "사용자 지정 서버 사용 중 ({desktop})",
        ),
        "host_linux_grdctl_ok" => tr(
            "已检测到 GNOME Remote Desktop (grdctl)",
            "GNOME Remote Desktop (grdctl) detected",
            "GNOME Remote Desktop (grdctl) を検出しました",
            "GNOME Remote Desktop (grdctl) 감지됨",
        ),
        "host_linux_grdctl_missing" => tr(
            "当前为 GNOME Wayland，但未检测到 grdctl，请安装 gnome-remote-desktop 并在系统设置中启用共享",
            "GNOME Wayland detected, but grdctl is missing. Install gnome-remote-desktop and enable sharing in system settings.",
            "GNOME Wayland ですが grdctl が見つかりません。gnome-remote-desktop をインストールして設定で共有を有効にしてください。",
            "GNOME Wayland 환경이지만 grdctl이 없습니다. gnome-remote-desktop을 설치하고 시스템 설정에서 공유를 활성화하세요.",
        ),
        "host_linux_krfb_ok" => tr(
            "已检测到 KDE 桌面共享 (krfb)",
            "KDE Desktop Sharing (krfb) detected",
            "KDE デスクトップ共有 (krfb) を検出しました",
            "KDE 데스크톱 공유 (krfb) 감지됨",
        ),
        "host_linux_krfb_missing" => tr(
            "当前为 KDE Wayland，尚未安装 krfb，可一键安装",
            "KDE Wayland detected, but krfb is not installed. Click to install.",
            "KDE Wayland ですが krfb が未インストールです。ワンクリックでインストールできます。",
            "KDE Wayland 환경이며 krfb가 설치되어 있지 않습니다. 원클릭으로 설치할 수 있습니다.",
        ),
        "host_linux_wayvnc_ok" => tr(
            "已检测到 wayvnc，可开启本机 Wayland 被控",
            "wayvnc detected. Ready to start local Wayland hosting.",
            "wayvnc を検出しました。Wayland ホストを開始できます。",
            "wayvnc 감지됨. 로컬 Wayland 호스트를 시작할 수 있습니다.",
        ),
        "host_linux_wayvnc_missing" => tr(
            "当前为 Wayland 桌面，尚未安装 wayvnc，可一键安装",
            "Wayland desktop detected, but wayvnc is not installed. Click to install.",
            "Wayland デスクトップですが wayvnc が未インストールです。ワンクリックでインストールできます。",
            "Wayland 데스크톱이며 wayvnc가 설치되어 있지 않습니다. 원클릭으로 설치할 수 있습니다.",
        ),
        "host_linux_x11vnc_ok" => tr(
            "已检测到 x11vnc，可开启本机 X11 被控",
            "x11vnc detected. Ready to start local X11 hosting.",
            "x11vnc を検出しました。X11 ホストを開始できます。",
            "x11vnc 감지됨. 로컬 X11 호스트를 시작할 수 있습니다.",
        ),
        "host_linux_x0vnc_ok" => tr(
            "已检测到 x0vncserver，可开启本机 X11 被控",
            "x0vncserver detected. Ready to start local X11 hosting.",
            "x0vncserver を検出しました。X11 ホストを開始できます。",
            "x0vncserver 감지됨. 로컬 X11 호스트를 시작할 수 있습니다.",
        ),
        "host_linux_x11vnc_missing" => tr(
            "当前为 X11 桌面，尚未安装 x11vnc，可一键安装",
            "X11 desktop detected, but x11vnc is not installed. Click to install.",
            "X11 デスクトップですが x11vnc が未インストールです。ワンクリックでインストールできます。",
            "X11 데스크톱이며 x11vnc가 설치되어 있지 않습니다. 원클릭으로 설치할 수 있습니다.",
        ),
        "host_macos_running" => tr(
            "macOS 原生「屏幕共享」运行中（端口 {port}），其他设备可通过 VNC 连接本机",
            "macOS native Screen Sharing is running (port {port}). Other devices can connect via VNC.",
            "macOS の画面共有が実行中です（ポート {port}）。他のデバイスから VNC で接続できます。",
            "macOS 기본 화면 공유가 실행 중입니다 (포트 {port}). 다른 기기에서 VNC로 연결할 수 있습니다.",
        ),
        "host_macos_guide" => tr(
            "请在「系统设置 → 通用 → 共享 → 屏幕共享」中手动开启原生屏幕共享（VncDock 不会自动修改系统设置）",
            "Please enable Screen Sharing manually in System Settings -> General -> Sharing -> Screen Sharing (VncDock does not modify OS settings).",
            "「システム設定 → 一般 → 共有 → 画面共有」から手動で有効にしてください（VncDock はシステム設定を自動変更しません）。",
            "시스템 설정 → 일반 → 공유 → 화면 공유에서 수동으로 활성화하세요 (VncDock은 OS 설정을 자동으로 변경하지 않습니다).",
        ),
        "host_running_detail" => tr(
            "本机被控已开启（{backend} · 端口 {port}）",
            "Local host running ({backend} · port {port})",
            "ローカルホスト稼働中（{backend}・ポート {port}）",
            "로컬 호스트 실행 중 ({backend} · 포트 {port})",
        ),
        "host_start_err" => tr(
            "无法启动本机 VNC 服务端：{e}",
            "Failed to start local VNC server: {e}",
            "ローカル VNC サーバーを起動できません：{e}",
            "로컬 VNC 서버를 시작할 수 없습니다: {e}",
        ),
        "host_exited_early" => tr(
            "VNC 服务端启动后立即退出（{status}），请检查端口 {port} 是否被占用或服务端参数是否兼容",
            "VNC server exited immediately ({status}). Check if port {port} is in use or if arguments are compatible.",
            "VNC サーバーが起動直後に終了しました（{status}）。ポート {port} の使用状況や引数を確認してください。",
            "VNC 서버가 시작 직후 종료되었습니다 ({status}). 포트 {port} 사용 여부나 옵션을 확인하세요.",
        ),
        "host_fixed_no_refresh" => tr(
            "当前为固定密码模式，无需刷新随机密码",
            "Fixed password mode is active; no random password to refresh",
            "固定パスワードモードのためランダムパスワードは更新できません",
            "고정 비밀번호 모드에서는 랜덤 비밀번호를 새로고침할 수 없습니다",
        ),
        "host_not_running" => tr(
            "本机被控未开启，请先开启被控",
            "Local host is not running. Start it first.",
            "ローカルホストが起動していません。先に開始してください。",
            "로컬 호스트가 실행 중이 아닙니다. 먼저 시작하세요.",
        ),
        "host_install_linux_only" => tr(
            "当前操作系统不支持通过 Linux 包管理器自动安装组件",
            "Auto-install via Linux package manager is only supported on Linux",
            "Linux パッケージマネージャによる自動インストールは Linux のみ対応しています",
            "Linux 패키지 관리자를 통한 자동 설치는 Linux에서만 지원됩니다",
        ),
        "host_install_need_sudo" => tr(
            "请输入本机登录密码（sudo）以安装组件",
            "Please enter your local login (sudo) password to install",
            "インストールするにはローカルの sudo パスワードを入力してください",
            "설치하려면 로컬 로그인(sudo) 비밀번호를 입력하세요",
        ),

        // main.rs
        "machine_not_found" => tr(
            "机器不存在",
            "Machine not found",
            "マシンが見つかりません",
            "머신을 찾을 수 없습니다",
        ),
        "disconnect_before_edit" => tr(
            "请先断开这台机器，再修改配置",
            "Disconnect this machine before editing its configuration",
            "設定を変更する前にこのマシンを切断してください",
            "설정을 수정하기 전에 이 머신의 연결을 해제하세요",
        ),
        "disconnect_before_delete" => tr(
            "请先断开连接",
            "Please disconnect first",
            "先に切断してください",
            "먼저 연결을 해제하세요",
        ),
        "invalid_language" => tr(
            "不支持的语言设置",
            "Unsupported language setting",
            "サポートされていない言語設定です",
            "지원하지 않는 언어 설정입니다",
        ),
        "invalid_cred_kind" => tr(
            "无效的凭据类型",
            "Invalid credential type",
            "無効な資格情報タイプです",
            "유효하지 않은 자격 증명 유형입니다",
        ),
        "probe_expired" => tr(
            "指纹确认已失效，请重新检查主机",
            "Fingerprint verification expired. Please probe the host again.",
            "フィンガープリントの確認が期限切れです。ホストを再確認してください。",
            "지문 확인이 만료되었습니다. 호스트를 다시 확인하세요.",
        ),
        "ssh_password_required" => tr(
            "请输入 SSH 密码",
            "Please enter the SSH password",
            "SSH パスワードを入力してください",
            "SSH 비밀번호를 입력하세요",
        ),
        "machine_already_active" => tr(
            "这台机器正在连接或已经打开",
            "This machine is already connecting or open",
            "このマシンはすでに接続中または開いています",
            "이 머신은 이미 연결 중이거나 열려 있습니다",
        ),
        "import_too_many" => tr(
            "导入后机器数量超过 500",
            "Importing would exceed the 500-machine limit",
            "インポート後のマシン数が 500 台を超えます",
            "가져오기 후 머신 수가 500대를 초과합니다",
        ),
        "remote_sudo_pw_required" => tr(
            "请输入远端 SSH / sudo 密码",
            "Please enter the remote SSH / sudo password",
            "リモートの SSH / sudo パスワードを入力してください",
            "원격 SSH / sudo 비밀번호를 입력하세요",
        ),
        "import_suffix" => tr(
            "{name}（导入）",
            "{name} (Imported)",
            "{name}（インポート）",
            "{name} (가져옴)",
        ),
        "embedded_dir_err" => tr(
            "无法创建内置组件目录：{e}",
            "Failed to create bundled component directory: {e}",
            "内蔵コンポーネントディレクトリを作成できません：{e}",
            "내장 구성 요소 디렉터리를 생성할 수 없습니다: {e}",
        ),
        "embedded_write_err" => tr(
            "无法写入内置 Viewer：{e}",
            "Failed to write bundled viewer: {e}",
            "内蔵 Viewer の書き込みに失敗しました：{e}",
            "내장 Viewer 쓰기에 실패했습니다: {e}",
        ),
        "embedded_flush_err" => tr(
            "无法刷新内置 Viewer：{e}",
            "Failed to flush bundled viewer: {e}",
            "内蔵 Viewer のフラッシュに失敗しました：{e}",
            "내장 Viewer 동기화에 실패했습니다: {e}",
        ),
        "embedded_save_err" => tr(
            "无法保存内置 Viewer：{e}",
            "Failed to save bundled viewer: {e}",
            "内蔵 Viewer の保存に失敗しました：{e}",
            "내장 Viewer 저장에 실패했습니다: {e}",
        ),
        "vnc_sid_err" => tr(
            "无法确认本机用户，不能创建密码临时文件；请留空 VNC 密码",
            "Unable to identify local user to secure password file; please leave VNC password blank",
            "ローカルユーザーを確認できないためパスワードファイルを作成できません。VNC パスワードを空欄にしてください",
            "로컬 사용자를 확인할 수 없어 임시 비밀번호 파일을 만들 수 없습니다. VNC 비밀번호를 비워 두세요",
        ),
        "vnc_acl_err" => tr(
            "无法限制密码临时文件权限；请留空 VNC 密码",
            "Failed to restrict password file permissions; please leave VNC password blank",
            "パスワードファイルの権限を制限できません。VNC パスワードを空欄にしてください",
            "비밀번호 파일 권한을 제한할 수 없습니다. VNC 비밀번호를 비워 두세요",
        ),
        "remote_no_output" => tr(
            "{prefix}（无输出）",
            "{prefix} (no output)",
            "{prefix}（出力なし）",
            "{prefix} (출력 없음)",
        ),
        "remote_cmd_timeout" => tr(
            "{prefix}超时",
            "{prefix} timed out",
            "{prefix}がタイムアウトしました",
            "{prefix} 시간 초과",
        ),
        "remote_no_pkg_mgr" => tr(
            "未检测到受支持的包管理器（apt-get / dnf / pacman），请手动安装 {pkg}",
            "No supported package manager (apt-get / dnf / pacman) found; please install {pkg} manually",
            "対応するパッケージマネージャ（apt-get / dnf / pacman）が見つかりません。{pkg} を手動でインストールしてください",
            "지원하는 패키지 관리자(apt-get / dnf / pacman)를 찾을 수 없습니다. {pkg}을(를) 수동으로 설치하세요",
        ),
        "remote_no_pass_file" => tr(
            "找不到 VNC 密码文件，请先在远端运行 x11vnc -storepasswd，或切换为自动临时密码模式",
            "VNC password file not found. Run x11vnc -storepasswd on the remote host or switch to auto ephemeral password mode.",
            "VNC パスワードファイルが見つかりません。リモートで x11vnc -storepasswd を実行するか、自動一時パスワードモードに切り替えてください。",
            "VNC 비밀번호 파일을 찾을 수 없습니다. 원격에서 x11vnc -storepasswd를 실행하거나 자동 임시 비밀번호 모드로 전환하세요.",
        ),
        "remote_unit_not_ready" => tr(
            "VncDock VNC 服务在运行但端口未就绪，请检查远端服务日志",
            "VncDock VNC service is running but the port is not ready. Check remote service logs.",
            "VncDock VNC サービスは実行中ですがポートが準備できていません。リモートのログを確認してください。",
            "VncDock VNC 서비스가 실행 중이지만 포트가 준비되지 않았습니다. 원격 서비스 로그를 확인하세요.",
        ),
        "remote_gnome_no_grdctl" => tr(
            "远端 GNOME 未安装 gnome-remote-desktop (grdctl)，请在系统设置中启用远程桌面",
            "Remote GNOME is missing gnome-remote-desktop (grdctl). Enable Remote Desktop in system settings.",
            "リモート GNOME に gnome-remote-desktop (grdctl) がありません。設定でリモートデスクトップを有効にしてください。",
            "원격 GNOME에 gnome-remote-desktop (grdctl)이 없습니다. 시스템 설정에서 원격 데스크톱을 활성화하세요.",
        ),
        "remote_missing_krfb" => tr(
            "远端 KDE Wayland 未安装 krfb，无法自动共享桌面",
            "Remote KDE Wayland is missing krfb for desktop sharing",
            "リモート KDE Wayland に krfb がインストールされていません",
            "원격 KDE Wayland에 krfb가 설치되어 있지 않습니다",
        ),
        "remote_missing_wayvnc" => tr(
            "远端 Wayland 桌面未安装 wayvnc，无法自动共享桌面",
            "Remote Wayland desktop is missing wayvnc for desktop sharing",
            "リモート Wayland デスクトップに wayvnc がインストールされていません",
            "원격 Wayland 데스크톱에 wayvnc가 설치되어 있지 않습니다",
        ),
        "remote_missing_x11vnc" => tr(
            "远端未安装 x11vnc，无法共享 X11 桌面",
            "Remote host is missing x11vnc for X11 desktop sharing",
            "リモートホストに x11vnc がインストールされていません",
            "원격 호스트에 x11vnc가 설치되어 있지 않습니다",
        ),
        "remote_missing_systemd_run" => tr(
            "远端缺少 systemd-run，无法按需启动 {tool}",
            "Remote host is missing systemd-run to launch {tool} on demand",
            "リモートに systemd-run がないため {tool} を起動できません",
            "원격 호스트에 systemd-run이 없어 {tool}을(를) 시작할 수 없습니다",
        ),
        "remote_missing_xauth" => tr(
            "找不到图形会话认证文件，请确认已登录桌面并检查 Xauthority 路径",
            "Graphical session auth file not found. Ensure a desktop session is logged in and check Xauthority path.",
            "グラフィカルセッションの認証ファイルが見つかりません。ログイン済みか Xauthority パスを確認してください。",
            "그래픽 세션 인증 파일을 찾을 수 없습니다. 데스크톱 로그인 상태와 Xauthority 경로를 확인하세요.",
        ),
        "host_native_h264_ready" => tr(
            "已内置原生 H.264 串流服务端，无需外部软件，点击即可开启",
            "Built-in native H.264 stream host is ready. No external server required.",
            "ネイティブ H.264 ストリームホストが内蔵されています。外部ソフト不要で開始できます。",
            "기본 H.264 스트림 호스트가 내장되어 있습니다. 별도 설치 없이 바로 시작할 수 있습니다.",
        ),
        "host_builtin_win_ready" => tr(
            "已内置 Windows 被控服务，无需额外安装，点击即可开启",
            "Built-in Windows VNC host is ready. No extra install required.",
            "Windows 向け VNC ホストが内蔵されています。追加インストール不要で開始できます。",
            "Windows용 VNC 호스트가 내장되어 있습니다. 별도 설치 없이 바로 시작할 수 있습니다.",
        ),
        "host_linux_start_err" => tr(
            "无法启动 {tool}：{e}",
            "Failed to start {tool}: {e}",
            "{tool} を起動できません：{e}",
            "{tool}을(를) 시작할 수 없습니다: {e}",
        ),
        "host_linux_grdctl_enable_err" => tr(
            "grdctl vnc enable 执行失败，请检查 GNOME 远程桌面设置",
            "grdctl vnc enable failed. Check GNOME Remote Desktop settings.",
            "grdctl vnc enable に失敗しました。GNOME リモートデスクトップ設定を確認してください。",
            "grdctl vnc enable 실행에 실패했습니다. GNOME 원격 데스크톱 설정을 확인하세요.",
        ),
        "host_install_exec_err" => tr(
            "无法执行安装命令：{e}",
            "Failed to run install command: {e}",
            "インストールコマンドを実行できません：{e}",
            "설치 명령을 실행할 수 없습니다: {e}",
        ),
        "host_install_wait_err" => tr(
            "等待安装完成失败：{e}",
            "Failed while waiting for installation: {e}",
            "インストールの完了待機に失敗しました：{e}",
            "설치 완료 대기 중 오류가 발생했습니다: {e}",
        ),
        "host_install_failed" => tr(
            "安装 {pkg} 失败，请检查密码或网络连接",
            "Failed to install {pkg}. Check your password or network connection.",
            "{pkg} のインストールに失敗しました。パスワードまたはネットワークを確認してください。",
            "{pkg} 설치에 실패했습니다. 비밀번호나 네트워크 연결을 확인하세요.",
        ),
        "host_install_failed_detail" => tr(
            "安装 {pkg} 失败：{detail}",
            "Failed to install {pkg}: {detail}",
            "{pkg} のインストールに失敗しました：{detail}",
            "{pkg} 설치에 실패했습니다: {detail}",
        ),
        "host_install_task_err" => tr(
            "安装任务异常：{e}",
            "Install task error: {e}",
            "インストールタスクエラー：{e}",
            "설치 작업 오류: {e}",
        ),
        "stream_not_vds1" => tr(
            "目标端口不是 VncDock 原生 H.264 服务端",
            "Target port is not a VncDock native H.264 stream server",
            "対象ポートは VncDock ネイティブ H.264 サーバーではありません",
            "대상 포트가 VncDock 기본 H.264 스트림 서버가 아닙니다",
        ),
        "stream_connected" => tr(
            "原生 H.264 流已连接",
            "Native H.264 stream connected",
            "ネイティブ H.264 ストリーム接続済み",
            "네이티브 H.264 스트림 연결됨",
        ),
        "listen_port_err" => tr(
            "无法监听端口 {port}：{e}",
            "Failed to listen on port {port}: {e}",
            "ポート {port} で待ち受けできません：{e}",
            "포트 {port}에서 수신 대기할 수 없습니다: {e}",
        ),
        "macos_screen_recording_denied" => tr(
            "无法捕获 macOS 屏幕，请在「系统设置 → 隐私与安全性 → 录屏」中授予 VncDock 权限",
            "Unable to capture macOS screen. Grant Screen Recording permission to VncDock in System Settings -> Privacy & Security -> Screen Recording.",
            "macOS の画面をキャプチャできません。「システム設定 → プライバシーとセキュリティ → 画面収録」で VncDock に権限を付与してください。",
            "macOS 화면을 캡처할 수 없습니다. 시스템 설정 → 개인정보 보호 및 보안 → 화면 기록에서 VncDock 권한을 허용하세요.",
        ),
        "macos_pixel_read_err" => tr(
            "无法读取 macOS 屏幕像素数据",
            "Failed to read macOS screen pixel data",
            "macOS の画面ピクセルデータを読み取れません",
            "macOS 화면 픽셀 데이터를 읽을 수 없습니다",
        ),
        "linux_x11_connect_err" => tr(
            "无法连接本地 X11 显示（请确认已登录 X11 会话并设置 DISPLAY，或在 Wayland 下切换为兼容 VNC 模式）：{e}",
            "Failed to connect to local X11 display (ensure an X11 session with DISPLAY is active, or switch to legacy VNC on Wayland): {e}",
            "ローカル X11 ディスプレイに接続できません（X11 セッションと DISPLAY を確認するか、Wayland では互換 VNC に切り替えてください）：{e}",
            "로컬 X11 디스플레이에 연결할 수 없습니다 (X11 세션 및 DISPLAY를 확인하거나 Wayland에서는 호환 VNC로 전환하세요): {e}",
        ),
        "linux_x11_capture_err" => tr(
            "X11 屏幕采集失败：{e}",
            "X11 screen capture failed: {e}",
            "X11 画面キャプチャに失敗しました：{e}",
            "X11 화면 캡처에 실패했습니다: {e}",
        ),
        "win_zlib_err" => tr(
            "zlib 压缩失败：{e}",
            "zlib compression failed: {e}",
            "zlib 圧縮に失敗しました：{e}",
            "zlib 압축에 실패했습니다: {e}",
        ),
        "win_rfb_timeout" => tr(
            "RFB 握手超时",
            "RFB handshake timed out",
            "RFB ハンドシェイクがタイムアウトしました",
            "RFB 핸드셰이크 시간이 초과되었습니다",
        ),
        "win_rfb_invalid_client" => tr(
            "无效的 RFB 客户端",
            "Invalid RFB client",
            "無効な RFB クライアントです",
            "유효하지 않은 RFB 클라이언트입니다",
        ),
        "win_rfb_no_vnc_auth" => tr(
            "客户端未选择 VNC 密码认证",
            "Client did not select VNC password authentication",
            "クライアントが VNC パスワード認証を選択しませんでした",
            "클라이언트가 VNC 비밀번호 인증을 선택하지 않았습니다",
        ),
        "win_screen_res_err" => tr(
            "无法获取当前桌面分辨率",
            "Failed to query current desktop resolution",
            "現在のデスクトップ解像度を取得できません",
            "현재 데스크톱 해상도를 가져올 수 없습니다",
        ),
        "win_screen_dc_err" => tr(
            "无法获取屏幕 DC",
            "Failed to acquire screen device context",
            "画面 DC を取得できません",
            "화면 DC를 가져올 수 없습니다",
        ),
        "win_mem_dc_err" => tr(
            "无法创建内存 DC",
            "Failed to create compatible memory DC",
            "メモリ DC を作成できません",
            "메모리 DC를 생성할 수 없습니다",
        ),
        "win_bitmap_err" => tr(
            "无法创建位图缓冲",
            "Failed to create bitmap buffer",
            "ビットマップバッファを作成できません",
            "비트맵 버퍼를 생성할 수 없습니다",
        ),
        "win_capture_blocked" => tr(
            "屏幕采集失败（可能处于锁屏或 UAC 界面）",
            "Screen capture failed (desktop may be locked or on UAC prompt)",
            "画面キャプチャに失敗しました（ロック画面または UAC 画面の可能性があります）",
            "화면 캡처에 실패했습니다 (잠금 화면 또는 UAC 프롬프트 상태일 수 있습니다)",
        ),
        _ => "",
    }
}

pub fn tf(key: &str, vars: &[(&str, &str)]) -> String {
    let mut out = t(key).to_string();
    for (k, v) in vars {
        out = out.replace(&format!("{{{k}}}"), v);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const ALL_KEYS: &[&str] = &[
        "invalid_machine_id",
        "invalid_machine_name",
        "invalid_host",
        "port_zero",
        "unsupported_mode",
        "ssh_user_vnc_required",
        "unsupported_auth",
        "unsupported_vnc_auth",
        "key_path_required",
        "invalid_display",
        "field_too_long",
        "host_port_zero",
        "server_path_invalid",
        "invalid_dpi_scale_mode",
        "invalid_encoding",
        "invalid_compression_quality",
        "viewer_not_found",
        "server_not_found",
        "config_dir_err",
        "config_read_err",
        "config_too_large",
        "config_parse_err",
        "config_version_err",
        "too_many_machines",
        "duplicate_machine_id",
        "config_save_err",
        "keyring_unavailable",
        "keyring_read_err",
        "keyring_save_err",
        "vnc_pw_format",
        "vnc_pw_format_short",
        "vnc_no_response",
        "vnc_read_err",
        "vnc_not_rfb",
        "vnc_handshake_timeout",
        "vnc_handshake_err",
        "vnc_auth_timeout",
        "vnc_auth_rejected",
        "vnc_auth_failed",
        "vnc_wrong_password",
        "ssh_timeout",
        "ssh_handshake_err",
        "ssh_no_host_key",
        "ssh_host_key_changed",
        "ssh_connect_err",
        "ssh_key_load_err",
        "ssh_auth_timeout",
        "ssh_auth_err",
        "ssh_auth_failed",
        "install_unsupported_tool",
        "install_need_sudo_pw",
        "install_remote_ok",
        "remote_start_err",
        "remote_install_err",
        "vnc_port_timeout",
        "vnc_port_unreachable",
        "session_cancelled",
        "session_disconnected",
        "viewer_closed",
        "viewer_exited",
        "viewer_proc_err",
        "ssh_dropped",
        "tunnel_err",
        "phase_authenticating",
        "phase_checking_desktop",
        "phase_starting_ephemeral",
        "phase_starting_x11",
        "phase_checking_vnc",
        "phase_connecting",
        "phase_installing_remote",
        "phase_viewer_ready",
        "phase_viewer_manual_auth",
        "pin_required",
        "autostart_local_only",
        "port_occupied",
        "vnc_not_ready",
        "vnc_direct_timeout",
        "vnc_direct_err",
        "viewer_spawn_err",
        "start_or_enable_autostart",
        "host_need_fixed_pw",
        "host_win_detected",
        "host_win_missing",
        "host_custom_server",
        "host_linux_grdctl_ok",
        "host_linux_grdctl_missing",
        "host_linux_krfb_ok",
        "host_linux_krfb_missing",
        "host_linux_wayvnc_ok",
        "host_linux_wayvnc_missing",
        "host_linux_x11vnc_ok",
        "host_linux_x0vnc_ok",
        "host_linux_x11vnc_missing",
        "host_macos_running",
        "host_macos_guide",
        "host_running_detail",
        "host_start_err",
        "host_exited_early",
        "host_fixed_no_refresh",
        "host_not_running",
        "host_install_linux_only",
        "host_install_need_sudo",
        "machine_not_found",
        "disconnect_before_edit",
        "disconnect_before_delete",
        "invalid_language",
        "invalid_cred_kind",
        "probe_expired",
        "ssh_password_required",
        "machine_already_active",
        "import_too_many",
        "remote_sudo_pw_required",
        "import_suffix",
        "embedded_dir_err",
        "embedded_write_err",
        "embedded_flush_err",
        "embedded_save_err",
        "vnc_sid_err",
        "vnc_acl_err",
        "remote_no_output",
        "remote_cmd_timeout",
        "remote_no_pkg_mgr",
        "remote_no_pass_file",
        "remote_unit_not_ready",
        "remote_gnome_no_grdctl",
        "remote_missing_krfb",
        "remote_missing_wayvnc",
        "remote_missing_x11vnc",
        "remote_missing_systemd_run",
        "remote_missing_xauth",
        "host_native_h264_ready",
        "host_builtin_win_ready",
        "host_linux_start_err",
        "host_linux_grdctl_enable_err",
        "host_install_exec_err",
        "host_install_wait_err",
        "host_install_failed",
        "host_install_failed_detail",
        "host_install_task_err",
        "stream_not_vds1",
        "stream_connected",
        "listen_port_err",
        "macos_screen_recording_denied",
        "macos_pixel_read_err",
        "linux_x11_connect_err",
        "linux_x11_capture_err",
        "win_zlib_err",
        "win_rfb_timeout",
        "win_rfb_invalid_client",
        "win_rfb_no_vnc_auth",
        "win_screen_res_err",
        "win_screen_dc_err",
        "win_mem_dc_err",
        "win_bitmap_err",
        "win_capture_blocked",
    ];

    #[test]
    fn supports_all_four_languages() {
        let prev = current_lang();
        for lang in ["zh", "en", "ja", "ko"] {
            set_lang(lang);
            assert_eq!(current_lang(), lang);
            for &k in ALL_KEYS {
                assert!(!t(k).is_empty(), "missing translation for {k} in {lang}");
            }
        }
        set_lang("en");
        assert!(t("viewer_not_found").contains("TigerVNC Viewer"));
        assert_eq!(
            tf("install_remote_ok", &[("tool", "wayvnc")]),
            "Successfully installed wayvnc on remote host"
        );
        set_lang("ja");
        assert!(t("viewer_not_found").contains("TigerVNC Viewer"));
        set_lang("ko");
        assert!(t("viewer_not_found").contains("TigerVNC Viewer"));
        // Unknown language does not panic or overwrite valid lang
        set_lang("fr");
        assert_eq!(current_lang(), "ko");
        assert!(is_valid_setting_lang(""));
        assert!(is_valid_setting_lang("zh"));
        assert!(is_valid_setting_lang("en"));
        assert!(is_valid_setting_lang("ja"));
        assert!(is_valid_setting_lang("ko"));
        assert!(!is_valid_setting_lang("fr"));
        set_lang(prev);
    }
}
