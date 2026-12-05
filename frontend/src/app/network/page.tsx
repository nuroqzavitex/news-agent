import { Bot, Network as NetworkIcon, Share2, WifiOff } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { ApiUnreachableNotice } from "@/components/api-error";
import { Alert, Badge, EmptyState, IconChip, PageHeader, Panel } from "@/components/ui";
import { api, ApiUnreachable, type Network } from "@/lib/api";
import { formatAgo } from "@/lib/format";

import { TestCall } from "./test-call";

export const metadata: Metadata = { title: "Mạng agent" };

const WINDOW_MINUTES = 60;

export default function NetworkPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={NetworkIcon}
        title="Mạng agent"
        description="Các agent khác mà agent này tìm thấy qua Registry và lượng message trao đổi với từng agent trong giờ qua."
      />
      <Suspense fallback={<div aria-hidden className="h-[480px] animate-pulse rounded-xl bg-line/60" />}>
        <NetworkView />
      </Suspense>
    </div>
  );
}

type Node = { id: string; label: string; sub: string; x: number; y: number; self: boolean; known: boolean };
type Edge = { peer: string; out: number; in: number; failed: number; latency: number | null };

const W = 720;
const H = 440;

/** This agent in the middle, the others on a circle around it. */
function layout(data: Network): { nodes: Node[]; edges: Edge[] } {
  const self = data.nodes.find((n) => n.is_self)!;
  const known = data.nodes.filter((n) => !n.is_self);
  const strangers = [...new Set(data.edges.map((e) => e.peer))].filter((p) => !known.some((n) => n.agent_id === p));
  const others = [
    ...known.map((n) => ({ id: n.agent_id, sub: n.capabilities.join(", "), known: true })),
    ...strangers.map((id) => ({ id, sub: "chưa đăng ký", known: false })),
  ];
  const r = Math.min(W, H) / 2 - 70;
  const nodes: Node[] = [
    { id: self.agent_id, label: self.agent_id, sub: "agent này", x: W / 2, y: H / 2, self: true, known: true },
    ...others.map((o, i) => {
      const angle = (2 * Math.PI * i) / Math.max(others.length, 1) - Math.PI / 2;
      return { ...o, label: o.id, x: W / 2 + r * 1.35 * Math.cos(angle), y: H / 2 + r * Math.sin(angle), self: false };
    }),
  ];
  const byPeer = new Map<string, Edge>();
  for (const e of data.edges) {
    const edge = byPeer.get(e.peer) ?? { peer: e.peer, out: 0, in: 0, failed: 0, latency: null };
    if (e.direction === "outbound") edge.out += e.messages;
    else edge.in += e.messages;
    edge.failed += e.failed;
    edge.latency = e.avg_latency_ms ?? edge.latency;
    byPeer.set(e.peer, edge);
  }
  return { nodes, edges: [...byPeer.values()] };
}

async function NetworkView() {
  await connection();
  let data: Network;
  try {
    data = await api.network(WINDOW_MINUTES);
  } catch (error) {
    if (error instanceof ApiUnreachable) return <ApiUnreachableNotice />;
    throw error;
  }
  const { nodes, edges } = layout(data);
  const center = nodes[0];
  const maxMessages = Math.max(1, ...edges.map((e) => e.in + e.out));
  const now = new Date();
  const lastSeen = new Map(data.edges.map((e) => [e.peer, e.last_at]));

  return (
    <>
      {!data.registry_ok && (
        <Alert icon={WifiOff} tone="amber">
          Không kết nối được Registry. Danh sách dưới đây là các agent đã biết từ trước, lấy từ bộ nhớ đệm.
        </Alert>
      )}
      <Panel
        id="graph-title"
        icon={Share2}
        title={`Message trong ${WINDOW_MINUTES} phút qua`}
        bodyClassName="bg-[radial-gradient(circle_at_center,var(--color-action-soft)_0,transparent_60%)] p-5"
        actions={
          <p className="flex gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="h-1 w-5 rounded-full bg-action" /> không lỗi
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="h-1 w-5 rounded-full bg-warn" /> có message lỗi
            </span>
          </p>
        }
      >
        <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto w-full max-w-3xl" role="img" aria-labelledby="graph-desc">
          <defs>
            <linearGradient id="self-fill" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="var(--color-action)" />
              <stop offset="1" stopColor="var(--color-violet)" />
            </linearGradient>
          </defs>
          <desc id="graph-desc">
            {nodes.length - 1} agent quanh {center.id}. Đường càng dày thì càng nhiều message. Chi tiết ở bảng bên dưới.
          </desc>
          {edges.map((e) => {
            const node = nodes.find((n) => n.id === e.peer);
            if (!node) return null;
            const total = e.in + e.out;
            return (
              <g key={e.peer} className="group">
                <line
                  x1={center.x}
                  y1={center.y}
                  x2={node.x}
                  y2={node.y}
                  stroke={e.failed ? "var(--color-warn)" : "var(--color-action)"}
                  strokeOpacity={e.failed ? 0.9 : 0.55}
                  strokeWidth={1.5 + (3.5 * total) / maxMessages}
                  strokeLinecap="round"
                />
                <line x1={center.x} y1={center.y} x2={node.x} y2={node.y} stroke="transparent" strokeWidth={16} />
                <text
                  x={center.x + (node.x - center.x) * 0.42}
                  y={center.y + (node.y - center.y) * 0.42 - 6}
                  textAnchor="middle"
                  stroke="var(--color-surface)"
                  strokeWidth={4}
                  paintOrder="stroke"
                  strokeLinejoin="round"
                  className="fill-ink text-[12px] font-semibold"
                >
                  {total}
                </text>
                <title>
                  {`${e.out} gửi đi, ${e.in} nhận về, ${e.failed} lỗi${e.latency ? `, trung bình ${e.latency} ms` : ""}`}
                </title>
              </g>
            );
          })}
          {nodes.map((n) => (
            <g key={n.id}>
              {n.self && <circle cx={n.x} cy={n.y} r={42} fill="var(--color-action)" opacity={0.12} />}
              <circle
                cx={n.x}
                cy={n.y}
                r={n.self ? 30 : 20}
                fill={n.self ? "url(#self-fill)" : n.known ? "var(--color-teal-soft)" : "var(--color-surface)"}
                stroke={n.self ? "none" : n.known ? "var(--color-teal)" : "var(--color-muted)"}
                strokeWidth={2}
                strokeDasharray={n.known ? undefined : "4 3"}
              />
              <text x={n.x} y={n.y + (n.self ? 48 : 36)} textAnchor="middle" stroke="var(--color-surface)" strokeWidth={4} paintOrder="stroke" strokeLinejoin="round" className="fill-ink text-[13px] font-medium">
                {n.label}
              </text>
              <text x={n.x} y={n.y + (n.self ? 64 : 52)} textAnchor="middle" stroke="var(--color-surface)" strokeWidth={4} paintOrder="stroke" strokeLinejoin="round" className="fill-muted text-[11px]">
                {n.sub.length > 34 ? `${n.sub.slice(0, 33)}…` : n.sub}
              </text>
            </g>
          ))}
        </svg>
      </Panel>

      <section aria-labelledby="agents-title" className="flex flex-col gap-3">
        <h2 id="agents-title" className="text-sm font-semibold">
          {data.nodes.length - 1} agent khác đã biết
        </h2>
        {data.nodes.length <= 1 ? (
          <div className="rounded-xl border border-dashed border-line bg-surface">
            <EmptyState icon={Bot}>Chưa tìm thấy agent nào khác trong Registry.</EmptyState>
          </div>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {data.nodes
              .filter((n) => !n.is_self)
              .map((n) => {
                const edge = edges.find((e) => e.peer === n.agent_id);
                return (
                  <li
                    key={n.agent_id}
                    className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-[0_1px_2px_rgba(15,26,46,0.04)]"
                  >
                    <div className="flex items-start gap-3">
                      <IconChip icon={Bot} tone="teal" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{n.agent_id}</p>
                        <p className="text-xs text-muted">
                          {n.domain}, {n.source === "cache" ? "từ bộ nhớ đệm" : "từ Registry"}
                        </p>
                      </div>
                      {edge ? (
                        <Badge tone={edge.failed ? "amber" : "green"} dot>
                          {edge.failed ? `${edge.failed} lỗi` : "ổn định"}
                        </Badge>
                      ) : (
                        <Badge>chưa liên lạc</Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {n.capabilities.map((c) => (
                        <Badge key={c} tone="blue">
                          {c}
                        </Badge>
                      ))}
                    </div>
                    <p className="truncate font-mono text-xs text-muted" title={n.endpoint}>
                      {n.endpoint}
                    </p>
                    <p className="text-xs text-muted">
                      {edge
                        ? `${edge.out} message gửi đi, ${edge.in} nhận về, lần cuối ${formatAgo(lastSeen.get(n.agent_id), now)}`
                        : `Chưa trao đổi message trong ${WINDOW_MINUTES} phút qua`}
                    </p>
                    <div className="border-t border-line pt-1">
                      <TestCall agentId={n.agent_id} capabilities={n.capabilities} />
                    </div>
                  </li>
                );
              })}
          </ul>
        )}
      </section>
    </>
  );
}
