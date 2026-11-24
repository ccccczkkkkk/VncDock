import { ArrowRight, Clock3 } from "lucide-react";
import { useI18n } from "../i18n";
import { Machine } from "../model";
import { Log } from "./shared";

export function ActivityView({
  logs,
  machines,
  onGoMachines,
}: {
  logs: Log[];
  machines: Machine[];
  onGoMachines: () => void;
}) {
  const { lang, t } = useI18n();

  if (!logs.length) {
    return (
      <section className="activity-panel">
        <div className="empty">
          <Clock3 size={28} />
          <h3>{t("activity.empty")}</h3>
          <button type="button" className="secondary" onClick={onGoMachines}>
            {t("activity.back")}
            <ArrowRight size={14} />
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="activity-panel">
      {[...logs].reverse().map((l, idx) => (
        <div className="log-row" key={l.seq ?? `${l.id}-${l.time}-${idx}`}>
          <span className="log-dot" />
          <time>
            {new Date(l.time).toLocaleTimeString(
              lang === "zh" ? "zh-CN" : "en-US",
              { hour12: false },
            )}
          </time>
          <strong>
            {machines.find((m) => m.id === l.id)?.name ||
              t("activity.deletedMachine")}
          </strong>
          <p>{l.message}</p>
        </div>
      ))}
    </section>
  );
}
