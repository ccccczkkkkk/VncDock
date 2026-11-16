import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { AlertCircle, Check, Search } from "lucide-react";
import { call, native } from "../api";
import { Config } from "../model";
import { Field, Modal } from "./Modal";
import { errorMessage } from "./shared";

export function SettingsModal({
  config,
  onClose,
  onSave,
}: {
  config: Config;
  onClose: () => void;
  onSave: (c: Config) => void;
}) {
  const [path, setPath] = useState(config.settings.viewerPath);
  const [location, setLocation] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    call<string>("data_location")
      .then(setLocation)
      .catch(() => {});
  }, []);

  async function submit() {
    setError("");
    try {
      onSave(
        await call("save_settings", {
          settings: { viewerPath: path.trim() },
        }),
      );
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Modal title="应用设置" onClose={onClose} onSubmit={submit}>
      <div className="modal-body">
        <Field label="TigerVNC Viewer 路径">
          <div className="input-action">
            <input
              value={path}
              onChange={(e) => setPath(e.target.value)}
              placeholder="选择 vncviewer 可执行文件"
            />
            <button
              type="button"
              className="secondary small"
              onClick={async () => {
                if (!native) return;
                const p = await open({ multiple: false });
                if (p) setPath(p);
              }}
            >
              浏览
            </button>
          </div>
        </Field>
        <button
          type="button"
          className="text-btn"
          onClick={async () => {
            try {
              const p = await call<string | null>("discover_viewer");
              if (p) {
                setPath(p);
                setError("");
              } else {
                setError("未自动检测到 TigerVNC Viewer，请手动选择");
              }
            } catch (e) {
              setError(errorMessage(e));
            }
          }}
        >
          <Search size={14} />
          自动查找
        </button>

        <div className="section-heading" style={{ marginTop: 20 }}>
          本地配置目录
        </div>
        <code className="path-box">{location || "…"}</code>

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
        <button type="submit" className="primary">
          <Check size={15} />
          保存
        </button>
      </div>
    </Modal>
  );
}
