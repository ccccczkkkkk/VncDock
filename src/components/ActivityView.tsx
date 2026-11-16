import { ArrowRight, Clock3 } from "lucide-react";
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
  if (!logs.length) {
    return (
      <section className="activity-panel">
        <div className="empty">
          <Clock3 size={28} />
          <h3>暂无连接记录</h3>
          <button type="button" className="secondary" onClick={onGoMachines}>
            返回机器列表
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
            {new Date(l.time).toLocaleTimeString("zh-CN", { hour12: false })}
          </time>
          <strong>
            {machines.find((m) => m.id === l.id)?.name || "已删除机器"}
          </strong>
          <p>{l.message}</p>
        </div>
      ))}
    </section>
  );
}
