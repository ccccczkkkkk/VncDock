import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { AlertCircle, Check, Search } from "lucide-react";
import { call, native } from "../api";
import { Lang, useI18n } from "../i18n";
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
  const { lang, setLang, t } = useI18n();
  const [path, setPath] = useState(config.settings.viewerPath);
  const [selectedLang, setSelectedLang] = useState<Lang>(
    config.settings.language === "zh" || config.settings.language === "en"
      ? config.settings.language
      : lang,
  );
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
      const updated = await call<Config>("save_settings", {
        settings: { viewerPath: path.trim(), language: selectedLang },
      });
      setLang(selectedLang);
      onSave(updated);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Modal title={t("settings.title")} onClose={onClose} onSubmit={submit}>
      <div className="modal-body">
        <Field label={t("settings.language")}>
          <div className="segmented">
            <button
              type="button"
              className={selectedLang === "zh" ? "active" : ""}
              onClick={() => setSelectedLang("zh")}
            >
              {t("settings.langZh")}
            </button>
            <button
              type="button"
              className={selectedLang === "en" ? "active" : ""}
              onClick={() => setSelectedLang("en")}
            >
              {t("settings.langEn")}
            </button>
          </div>
        </Field>

        <Field label={t("settings.viewerPath")}>
          <div className="input-action">
            <input
              value={path}
              onChange={(e) => setPath(e.target.value)}
              placeholder={t("settings.viewerPlaceholder")}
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
              {t("app.browse")}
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
                setError(t("settings.viewerNotFound"));
              }
            } catch (e) {
              setError(errorMessage(e));
            }
          }}
        >
          <Search size={14} />
          {t("settings.autoDetect")}
        </button>

        <div className="section-heading" style={{ marginTop: 20 }}>
          {t("settings.dataDir")}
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
          {t("app.cancel")}
        </button>
        <button type="submit" className="primary">
          <Check size={15} />
          {t("app.save")}
        </button>
      </div>
    </Modal>
  );
}
