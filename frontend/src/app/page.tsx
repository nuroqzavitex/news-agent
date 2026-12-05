import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Gauge,
  Inbox,
  LayoutDashboard,
  Newspaper,
  Send,
  ShieldAlert,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { ApiUnreachableNotice } from "@/components/api-error";
import { LatencyChart, RequestsChart } from "@/components/charts";
import { CrawlGrid, CrawlGridFallback } from "@/components/crawl-grid";
import { Alert, Badge, button, EmptyState, PageHeader, Panel, SourceBadge, StatTile } from "@/components/ui";
import { api, ApiUnreachable, type Health, type Metrics, type SearchHit, type SearchResult, type SourceOut } from "@/lib/api";
import { formatAgo, formatPublished } from "@/lib/format";

// The root page shares the root layout's segment, so the title template does not apply here.
export const metadata: Metadata = { title: { absolute: "Tổng quan | News Agent" } };

const WINDOW_MINUTES = 60;

const datelineFmt = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

export default function OverviewPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={LayoutDashboard}
        title="Tổng quan"
        description="Tình trạng agent, lưu lượng từ agent khác và tin vừa thu thập."
      />
      <Suspense fallback={<OverviewFallback />}>
        <Overview />
      </Suspense>
      <Suspense fallback={<CrawlGridFallback />}>
        <CrawlGrid />
      </Suspense>
    </div>
  );
}

const DEP_LABEL: Record<string, string> = {
  db: "PostgreSQL",
  redis: "Redis",
  crawler: "Crawler",
  llm: "Gemini",
  registry: "Registry (Team 1)",
  broker: "Broker (Team 2)",
  identity: "Identity (Team 3)",
  tracer: "Observability (Team 4)",
};

const FAULT_LABEL: Record<string, string> = {
  inbound_delay_s: "agent trả lời chậm",
  inbound_fail_status: "agent trả lỗi",
  llm_down: "Gemini down",
  registry_down: "Registry down",
  identity_down: "Identity down",
  tracer_down: "Observability down",
};

function depBroken(name: string, value: string): boolean {
  return value !== "ok" && !(name === "llm" && value === "not_configured");
}

/** One sentence on whether the agent is doing its job. */
function leadSentence(health: Health, metrics: Metrics): string {
  const broken = Object.entries(health.deps)
    .filter(([name, value]) => depBroken(name, value))
    .map(([name]) => DEP_LABEL[name] ?? name);
  if (health.status === "offline") return "Agent mất kết nối cơ sở dữ liệu và chưa thể trả lời agent khác.";
  if (broken.length) return `Agent vẫn trả lời, nhưng ${broken.join(", ")} đang gặp sự cố.`;
  if (metrics.inbound_requests === 0) return "Agent đang hoạt động và chờ agent khác gửi yêu cầu.";
  return `Agent đang hoạt động và đã trả lời ${metrics.inbound_requests.toLocaleString("vi-VN")} yêu cầu từ agent khác trong giờ qua.`;
}

/** Newest article of each source, newest first. */
function latestPerSource(hits: SearchHit[]): SearchHit[] {
  const seen = new Set<string>();
  return hits.filter((hit) => !seen.has(hit.source) && seen.add(hit.source));
}

const vi = (n: number) => n.toLocaleString("vi-VN");

async function Overview() {
  await connection();
  let health: Health;
  let metrics: Metrics;
  let latest: SearchResult;
  let sources: SourceOut[];
  try {
    [health, metrics, latest, sources] = await Promise.all([
      api.health(),
      api.metrics(WINDOW_MINUTES),
      api.articles({ mode: "keyword", page: 1, page_size: 100 }),
      api.sources(),
    ]);
  } catch (error) {
    if (error instanceof ApiUnreachable) return <ApiUnreachableNotice />;
    throw error;
  }
  const now = new Date();
  const sourceNames = Object.fromEntries(sources.map((s) => [s.code, s.name]));
  const fronts = latestPerSource(latest.results);
  const healthy = health.status === "online" && !Object.entries(health.deps).some(([n, v]) => depBroken(n, v));
  const errorPct = metrics.error_rate * 100;

  return (
    <>
      {health.faults.length > 0 && (
        <Alert icon={ShieldAlert} tone="amber">
          Đang bật lỗi giả lập: {health.faults.map((f) => FAULT_LABEL[f] ?? f).join(", ")}.{" "}
          <Link href="/faults" className="font-semibold text-action hover:underline">
            Tắt ở Fault lab
          </Link>
        </Alert>
      )}

      <div
        className={`relative overflow-hidden rounded-2xl p-6 text-white shadow-sm sm:p-7 ${
          healthy ? "bg-gradient-to-br from-[#1d3fd6] to-[#3a2fb8]" : "bg-gradient-to-br from-[#a85400] to-[#7a3b00]"
        }`}
      >
        <div aria-hidden className="absolute -top-16 -right-10 size-56 rounded-full bg-white/10" />
        <div aria-hidden className="absolute -right-24 -bottom-24 size-64 rounded-full bg-white/5" />
        <div className="relative flex flex-wrap items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/15">
            {healthy ? <CheckCircle2 aria-hidden className="size-6" /> : <AlertTriangle aria-hidden className="size-6" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="mb-1 text-xs font-medium tracking-wide text-white/70 uppercase">{datelineFmt.format(now)}</p>
            <p className="max-w-[46ch] text-xl leading-snug font-semibold text-balance sm:text-2xl">
              {leadSentence(health, metrics)}
            </p>
            <p className="mt-2 text-sm text-white/80">
              {health.agent_id} đang giữ {vi(latest.count)} bài từ {sources.length} báo, tin mới nhất thu thập{" "}
              {formatAgo(latest.freshness, now)}.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          icon={Inbox}
          tone="blue"
          label="Yêu cầu từ agent khác"
          value={vi(metrics.inbound_requests)}
          hint={`${vi(metrics.requests_per_minute)} mỗi phút, trong ${WINDOW_MINUTES} phút qua`}
        />
        <StatTile
          icon={Gauge}
          tone="violet"
          label="Độ trễ p95"
          value={metrics.p95_ms === null ? "chưa có" : `${Math.round(metrics.p95_ms)} ms`}
          hint="95% yêu cầu được trả lời nhanh hơn"
        />
        <StatTile
          icon={AlertTriangle}
          tone={errorPct > 5 ? "amber" : "green"}
          label="Tỉ lệ lỗi"
          value={`${errorPct.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`}
          hint={`${vi(metrics.rejected)} bị từ chối, ${vi(metrics.duplicates)} message trùng`}
        />
        <StatTile
          icon={Send}
          tone="teal"
          label="Lần gọi agent khác"
          value={vi(metrics.outbound_calls)}
          hint={`${vi(metrics.outbound_failed)} thất bại, ${vi(metrics.retries)} lần retry`}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel
          title="Lưu lượng trong 60 phút qua"
          icon={Activity}
          id="traffic-title"
          actions={
            <Link href="/messages" className={button.link}>
              Nhật ký message <ArrowRight aria-hidden className="size-4" />
            </Link>
          }
        >
          {metrics.inbound_requests > 0 ? (
            <div className="grid gap-8 md:grid-cols-2">
              <RequestsChart points={metrics.series} />
              <LatencyChart points={metrics.series} />
            </div>
          ) : (
            <EmptyState icon={Activity}>
              Chưa có agent nào gọi tới agent này trong {WINDOW_MINUTES} phút qua. Gửi thử bằng{" "}
              <code className="rounded bg-panel px-1">scripts/send.py</code> hoặc từ trang Mạng agent của agent khác.
            </EmptyState>
          )}
          {metrics.by_capability.length > 0 && (
            <table className="mt-6 w-full text-sm">
              <caption className="sr-only">Số request và độ trễ theo capability</caption>
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th scope="col" className="pb-2 font-medium">Capability</th>
                  <th scope="col" className="pb-2 text-right font-medium">Request</th>
                  <th scope="col" className="pb-2 text-right font-medium">Lỗi</th>
                  <th scope="col" className="pb-2 text-right font-medium">p50</th>
                  <th scope="col" className="pb-2 text-right font-medium">p95</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line border-t border-line">
                {metrics.by_capability.map((c) => (
                  <tr key={c.capability}>
                    <th scope="row" className="py-2.5 text-left font-normal">
                      <Badge tone="blue">{c.capability}</Badge>
                    </th>
                    <td className="py-2.5 text-right font-medium">{c.requests}</td>
                    <td className={`py-2.5 text-right ${c.errors ? "font-semibold text-warn" : "text-muted"}`}>{c.errors}</td>
                    <td className="py-2.5 text-right">{c.p50_ms === null ? "–" : `${Math.round(c.p50_ms)} ms`}</td>
                    <td className="py-2.5 text-right">{c.p95_ms === null ? "–" : `${Math.round(c.p95_ms)} ms`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel
          title="Tin mới nhất của từng báo"
          icon={Newspaper}
          id="fronts-title"
          bodyClassName=""
          actions={
            <Link href="/news" className={button.link}>
              Tất cả tin <ArrowRight aria-hidden className="size-4" />
            </Link>
          }
        >
          {fronts.length ? (
            <ol className="divide-y divide-line">
              {fronts.map((hit) => (
                <li key={hit.id}>
                  <Link href={`/news/${hit.id}`} className="group block px-5 py-3.5 hover:bg-panel">
                    <p className="flex items-center gap-2 text-xs text-muted">
                      <SourceBadge code={hit.source} name={sourceNames[hit.source] ?? hit.source} />
                      <time dateTime={hit.published_at ?? undefined}>{formatPublished(hit.published_at, now)}</time>
                    </p>
                    <p className="mt-1.5 font-serif text-[17px] leading-snug font-medium text-pretty group-hover:text-action">
                      {hit.title}
                    </p>
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState icon={Newspaper}>Chưa có bài nào. Bấm Thu thập ngay ở khối bên dưới.</EmptyState>
          )}
        </Panel>
      </div>
    </>
  );
}

function OverviewFallback() {
  return (
    <div aria-hidden className="flex flex-col gap-6">
      <div className="h-32 animate-pulse rounded-2xl bg-line/60" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-line/60" />
        ))}
      </div>
      <div className="h-96 animate-pulse rounded-xl bg-line/60" />
    </div>
  );
}
