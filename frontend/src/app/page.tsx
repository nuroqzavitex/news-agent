import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { ApiUnreachableNotice } from "@/components/api-error";
import { LatencyChart, RequestsChart } from "@/components/charts";
import { CrawlGrid, CrawlGridFallback } from "@/components/crawl-grid";
import { api, ApiUnreachable, type Health, type Metrics, type SearchHit, type SearchResult, type SourceOut } from "@/lib/api";
import { formatAgo, formatPublished } from "@/lib/format";

// The root page shares the root layout's segment, so the title template does not apply here.
export const metadata: Metadata = { title: { absolute: "Tổng quan | News Agent" } };

const WINDOW_MINUTES = 60;

export default function OverviewPage() {
  return (
    <div className="flex flex-col gap-14">
      <Suspense fallback={<div aria-hidden className="h-[720px]" />}>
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

function depState(name: string, value: string): { ok: boolean; text: string } {
  if (value === "ok") return { ok: true, text: "hoạt động" };
  if (name === "llm" && value === "not_configured") return { ok: true, text: "chưa có key, dùng fallback" };
  if (value === "never_ran") return { ok: false, text: "chưa chạy lần nào" };
  if (value.startsWith("stale")) return { ok: false, text: "dữ liệu cũ, crawler không chạy" };
  if (value === "down") return { ok: false, text: "không kết nối được" };
  return { ok: false, text: value };
}

const datelineFmt = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** The front page's lead: one sentence on whether the agent is doing its job. */
function leadSentence(health: Health, metrics: Metrics): string {
  const broken = Object.entries(health.deps)
    .filter(([name, value]) => !depState(name, value).ok)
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

  const kpis = [
    { label: "request mỗi phút", value: metrics.requests_per_minute.toLocaleString("vi-VN") },
    { label: "độ trễ p95", value: metrics.p95_ms === null ? "chưa có" : `${Math.round(metrics.p95_ms)} ms` },
    { label: "tỉ lệ lỗi", value: `${(metrics.error_rate * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%` },
    { label: "lần retry khi gọi agent khác", value: metrics.retries.toLocaleString("vi-VN") },
  ];

  return (
    <>
      {health.faults.length > 0 && (
        <p role="alert" className="rounded-md border border-warn/40 bg-warn-soft px-5 py-3 text-sm">
          Đang bật lỗi giả lập: {health.faults.map((f) => FAULT_LABEL[f] ?? f).join(", ")}.{" "}
          <Link href="/faults" className="font-medium text-action hover:underline">
            Tắt ở Fault lab
          </Link>
        </p>
      )}

      <section aria-labelledby="lead" className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div>
          <p className="text-sm text-muted">
            <span className="first-letter:uppercase">{datelineFmt.format(now)}</span>. Tin mới nhất thu thập{" "}
            {formatAgo(latest.freshness, now)}.
          </p>
          <h1 id="lead" className="mt-4 font-serif text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl">
            {leadSentence(health, metrics)}
          </h1>
          <p className="mt-5 max-w-[60ch] text-lg leading-relaxed text-muted">
            Đang giữ {latest.count.toLocaleString("vi-VN")} bài từ {sources.length} báo. Trong giờ qua agent gọi agent
            khác {metrics.outbound_calls.toLocaleString("vi-VN")} lần
            {metrics.outbound_failed ? `, ${metrics.outbound_failed} lần không thành công` : ", không lần nào thất bại"}.
          </p>
        </div>

        <aside aria-labelledby="fronts-title" className="lg:border-l lg:border-line lg:pl-10">
          <h2 id="fronts-title" className="text-sm font-medium text-muted">
            Tin mới nhất của từng báo
          </h2>
          {fronts.length ? (
            <ol className="mt-2 divide-y divide-line">
              {fronts.map((hit) => (
                <li key={hit.id} className="py-3.5">
                  <p className="text-xs text-muted">
                    <span className="font-medium text-ink">{sourceNames[hit.source] ?? hit.source}</span>{" "}
                    <time dateTime={hit.published_at ?? undefined}>{formatPublished(hit.published_at, now)}</time>
                  </p>
                  <Link
                    href={`/news/${hit.id}`}
                    className="mt-1 block font-serif text-lg leading-snug font-medium text-pretty hover:text-action hover:underline"
                  >
                    {hit.title}
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-sm text-muted">
              Chưa có bài nào. Crawler chạy mỗi 10 phút, hoặc bấm Thu thập ngay ở cuối trang.
            </p>
          )}
          <Link href="/news" className="mt-2 inline-block text-sm font-medium text-action hover:underline">
            Xem và tìm trong tất cả tin
          </Link>
        </aside>
      </section>

      <section aria-labelledby="traffic-title" className="rounded-lg border border-line bg-surface p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="traffic-title" className="font-bold">
            {metrics.inbound_requests.toLocaleString("vi-VN")} request từ agent khác trong {WINDOW_MINUTES} phút qua
          </h2>
          <Link href="/messages" className="text-sm font-medium text-action hover:underline">
            Xem nhật ký message
          </Link>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {kpis.map((kpi) => (
            <div key={kpi.label}>
              <dt className="text-xs text-muted">{kpi.label}</dt>
              <dd className="text-2xl font-bold tracking-tight">{kpi.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-muted">
          {metrics.outbound_calls} lần gọi agent khác ({metrics.outbound_failed} thất bại), {metrics.duplicates} message
          trùng được trả lại reply cũ, {metrics.rejected} message bị từ chối vì token không hợp lệ.
        </p>
        {metrics.inbound_requests > 0 ? (
          <div className="mt-6 grid gap-8 lg:grid-cols-2">
            <RequestsChart points={metrics.series} />
            <LatencyChart points={metrics.series} />
          </div>
        ) : (
          <p className="mt-6 rounded-md border border-dashed border-line px-5 py-8 text-center text-sm text-muted">
            Chưa có agent nào gọi tới agent này trong {WINDOW_MINUTES} phút qua, nên chưa có biểu đồ. Thử gửi message
            bằng <code>scripts/send.py</code> hoặc từ trang Mạng agent của một agent khác.
          </p>
        )}
        {metrics.by_capability.length > 0 && (
          <table className="mt-6 w-full text-sm">
            <caption className="sr-only">Số request và độ trễ theo capability</caption>
            <thead className="text-left text-xs text-muted">
              <tr>
                <th scope="col" className="pb-2 font-normal">Capability</th>
                <th scope="col" className="pb-2 text-right font-normal">Request</th>
                <th scope="col" className="pb-2 text-right font-normal">Lỗi</th>
                <th scope="col" className="pb-2 text-right font-normal">p50</th>
                <th scope="col" className="pb-2 text-right font-normal">p95</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line border-t border-line">
              {metrics.by_capability.map((c) => (
                <tr key={c.capability}>
                  <th scope="row" className="py-2 text-left font-medium">{c.capability}</th>
                  <td className="py-2 text-right">{c.requests}</td>
                  <td className={`py-2 text-right ${c.errors ? "font-medium text-warn" : ""}`}>{c.errors}</td>
                  <td className="py-2 text-right">{c.p50_ms === null ? "–" : `${Math.round(c.p50_ms)} ms`}</td>
                  <td className="py-2 text-right">{c.p95_ms === null ? "–" : `${Math.round(c.p95_ms)} ms`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
