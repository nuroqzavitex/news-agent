import { ArrowLeft, Clock, ListTree, Users, Waypoints } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { ApiUnreachableNotice } from "@/components/api-error";
import { Badge, button, PageHeader, Panel, StatTile } from "@/components/ui";
import { api, ApiUnreachable, type MessageOut, type TraceEvent } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Trace" };

export default function TracePage({ params }: PageProps<"/traces/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/messages" className={`${button.link} self-start`}>
        <ArrowLeft aria-hidden className="size-4" />
        Về nhật ký message
      </Link>
      <Suspense fallback={<div aria-hidden className="h-96 animate-pulse rounded-xl bg-line/60" />}>
        <Trace params={params} />
      </Suspense>
    </div>
  );
}

type Span = { label: string; detail: string; start: number; end: number; failed: boolean; attempts: number };

/** One bar per request: when it started and how long it took. Replies are covered by their request's bar. */
function spans(messages: MessageOut[]): Span[] {
  return messages
    .filter((m) => m.type === "request" && m.latency_ms !== null)
    .map((m) => {
      const end = new Date(m.updated_at).getTime();
      const outbound = m.direction === "outbound";
      return {
        label: outbound ? `→ ${m.to_agent}` : `← ${m.from_agent}`,
        detail: `${m.capability ?? ""}${m.attempts > 1 ? `, ${m.attempts} lần thử` : ""}`,
        start: end - (m.latency_ms ?? 0),
        end,
        failed: m.status === "failed",
        attempts: m.attempts,
      };
    })
    .sort((a, b) => a.start - b.start);
}

const NOTABLE = new Set([
  "broker.retry", "client.failover", "registry.fallback_cache", "memory.conflict", "memory.stale",
  "llm.fallback", "msg.rejected", "msg.duplicate",
]);

async function Trace({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  let events: TraceEvent[];
  let messages: MessageOut[];
  try {
    [events, messages] = await Promise.all([
      api.trace(id),
      api.messages({ trace_id: id, page_size: 200 }).then((p) => p.items),
    ]);
  } catch (error) {
    if (error instanceof ApiUnreachable) return <ApiUnreachableNotice />;
    throw error;
  }
  if (events.length === 0 && messages.length === 0) notFound();

  const bars = spans(messages);
  const times = [
    ...events.map((e) => new Date(e.ts).getTime()),
    ...bars.flatMap((b) => [b.start, b.end]),
  ];
  const t0 = Math.min(...times);
  const total = Math.max(1, Math.max(...times) - t0);
  const pct = (t: number) => ((t - t0) / total) * 100;
  const agents = new Set(messages.flatMap((m) => [m.from_agent, m.to_agent]));

  return (
    <>
      <PageHeader
        icon={Waypoints}
        title="Trace"
        description={
          <>
            <code className="text-ink">{id}</code>, bắt đầu {formatDateTime(new Date(t0).toISOString())}
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile icon={Clock} tone="blue" label="Tổng thời gian" value={`${total.toLocaleString("vi-VN")} ms`} />
        <StatTile icon={Users} tone="teal" label="Agent tham gia" value={String(Math.max(agents.size, 1))} />
        <StatTile
          icon={ListTree}
          tone={events.some((e) => NOTABLE.has(e.event)) ? "amber" : "violet"}
          label="Sự kiện"
          value={String(events.length)}
          hint={`${events.filter((e) => NOTABLE.has(e.event)).length} sự kiện đáng chú ý`}
        />
      </div>

      {bars.length > 0 && (
        <Panel id="waterfall-title" icon={Waypoints} title="Message giữa các agent">
          <ol className="flex flex-col gap-2">
            {bars.map((b, i) => (
              <li key={i} className="grid items-center gap-x-4 sm:grid-cols-[13rem_1fr]">
                <span className="truncate text-sm">
                  <span className="font-medium">{b.label}</span> <span className="text-muted">{b.detail}</span>
                </span>
                <span className="group relative h-7 rounded-md bg-panel">
                  <span
                    className={`absolute inset-y-1 min-w-1 rounded ${b.failed ? "bg-warn" : "bg-gradient-to-r from-action to-violet"}`}
                    style={{ left: `${pct(b.start)}%`, width: `${pct(b.end) - pct(b.start)}%` }}
                  />
                  <span className="pointer-events-none absolute -top-1 z-10 hidden -translate-y-full rounded-md border border-line bg-surface px-2 py-1 text-xs whitespace-nowrap shadow-sm group-hover:block"
                    style={{ left: `${Math.min(pct(b.start), 70)}%` }}>
                    bắt đầu +{b.start - t0} ms, kéo dài {b.end - b.start} ms{b.failed ? ", thất bại" : ""}
                  </span>
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-2 flex justify-between text-xs text-muted sm:ml-[14rem]">
            <span>0 ms</span>
            <span>{total.toLocaleString("vi-VN")} ms</span>
          </div>
        </Panel>
      )}

      <Panel id="events-title" icon={ListTree} title={`${events.length} sự kiện`} bodyClassName="">
        <ol className="divide-y divide-line text-sm">
          {events.map((e, i) => {
            const at = new Date(e.ts).getTime() - t0;
            const notable = NOTABLE.has(e.event);
            return (
              <li key={i} className={`grid items-start gap-x-4 gap-y-1 px-5 py-2.5 sm:grid-cols-[5rem_14rem_1fr] ${notable ? "bg-warn-soft/50" : ""}`}>
                <span className="text-muted tabular-nums">+{at} ms</span>
                <span>
                  <Badge tone={notable ? "amber" : e.event.startsWith("msg.") ? "blue" : "slate"}>{e.event}</Badge>
                </span>
                <span className="break-words text-xs text-muted">
                  {Object.entries(e.attrs)
                    .filter(([, v]) => v !== null && v !== "")
                    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
                    .join("; ")}
                </span>
              </li>
            );
          })}
        </ol>
      </Panel>
    </>
  );
}
