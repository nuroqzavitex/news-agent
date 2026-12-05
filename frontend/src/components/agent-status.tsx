import { connection } from "next/server";

import { api, ApiUnreachable, type Health } from "@/lib/api";

const LABEL: Record<Health["status"], string> = {
  online: "Đang hoạt động",
  degraded: "Hoạt động hạn chế",
  offline: "Mất kết nối cơ sở dữ liệu",
};

const DOT: Record<Health["status"] | "unreachable", string> = {
  online: "bg-[#3ecf8e]",
  degraded: "bg-[#f5a524]",
  offline: "bg-[#f05252]",
  unreachable: "bg-[#f05252]",
};

/** Names of dependencies that are not healthy, e.g. "crawler: stale (2400s)". */
function problems(health: Health): string[] {
  return Object.entries(health.deps)
    .filter(([name, value]) => value !== "ok" && !(name === "llm" && value === "not_configured"))
    .map(([name, value]) => `${name}: ${value}`);
}

function uptime(seconds: number): string {
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} phút`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} giờ`;
  return `${Math.floor(seconds / 86_400)} ngày`;
}

export async function AgentStatus() {
  await connection();
  let health: Health;
  try {
    health = await api.health();
  } catch (error) {
    if (!(error instanceof ApiUnreachable)) throw error;
    return <StatusCard dot={DOT.unreachable} label="Không kết nối được agent-api" />;
  }
  const issues = problems(health);
  return (
    <StatusCard
      dot={DOT[health.status]}
      label={LABEL[health.status]}
      agentId={health.agent_id}
      detail={issues.length ? `Có vấn đề: ${issues.join(", ")}` : `Chạy liên tục ${uptime(health.uptime_s)}`}
      pulse={health.status === "online"}
    />
  );
}

export function AgentStatusFallback() {
  return <StatusCard dot="bg-sidebar-muted" label="Đang kiểm tra trạng thái" />;
}

function StatusCard({
  dot,
  label,
  agentId,
  detail,
  pulse = false,
}: {
  dot: string;
  label: string;
  agentId?: string;
  detail?: string;
  pulse?: boolean;
}) {
  return (
    <div className="rounded-xl bg-white/5 p-3.5">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <span aria-hidden className="relative flex size-2.5">
          {pulse && <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-60 ${dot}`} />}
          <span className={`relative inline-flex size-2.5 rounded-full ${dot}`} />
        </span>
        {label}
      </p>
      {agentId && <p className="mt-1.5 font-mono text-xs text-white/80">{agentId}</p>}
      {detail && <p className="mt-1 text-xs text-sidebar-muted">{detail}</p>}
    </div>
  );
}
