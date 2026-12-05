import { ArrowDownLeft, ArrowUpRight, ChevronRight, Filter, Inbox, ScrollText, Waypoints } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { ApiUnreachableNotice } from "@/components/api-error";
import { Badge, button, EmptyState, field as fieldBase, PageHeader, Pagination, Panel, type Tone } from "@/components/ui";
import { api, ApiUnreachable, type MessageOut, type MessagePage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Nhật ký message" };

const PAGE_SIZE = 50;
const STATUS_LABEL: Record<string, string> = {
  received: "đã nhận",
  processing: "đang xử lý",
  replied: "đã trả lời",
  delivered: "đã gửi",
  failed: "lỗi",
};
const STATUS_TONE: Record<string, Tone> = {
  received: "slate",
  processing: "blue",
  replied: "green",
  delivered: "green",
  failed: "red",
};
type Params = { direction?: string; status?: string; peer?: string; capability?: string; page?: string };

export default function MessagesPage({ searchParams }: PageProps<"/messages">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={ScrollText}
        title="Nhật ký message"
        description="Mọi message agent này nhận và gửi, mới nhất trước. Bấm một dòng để xem payload và trace."
      />
      <Suspense fallback={<Filters params={{}} />}>
        <MessageList searchParams={searchParams as Promise<Params>} />
      </Suspense>
    </div>
  );
}

function first(value: unknown): string {
  return (Array.isArray(value) ? value[0] : typeof value === "string" ? value : "")?.trim() ?? "";
}

const field = fieldBase;

function Filters({ params }: { params: Record<string, string> }) {
  return (
    <Form
      action="/messages"
      className="grid gap-3 rounded-xl border border-line bg-surface p-4 shadow-[0_1px_2px_rgba(15,26,46,0.04)] sm:grid-cols-[repeat(4,1fr)_auto]"
    >
      <label>
        <span className="sr-only">Chiều</span>
        <select name="direction" defaultValue={params.direction ?? ""} className={`w-full ${field}`}>
          <option value="">Cả gửi và nhận</option>
          <option value="inbound">Agent này nhận</option>
          <option value="outbound">Agent này gửi</option>
        </select>
      </label>
      <label>
        <span className="sr-only">Trạng thái</span>
        <select name="status" defaultValue={params.status ?? ""} className={`w-full ${field}`}>
          <option value="">Mọi trạng thái</option>
          {Object.entries(STATUS_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="sr-only">Agent</span>
        <input name="peer" defaultValue={params.peer ?? ""} placeholder="Agent, vd mock-finance-a" className={field} />
      </label>
      <label>
        <span className="sr-only">Capability</span>
        <input name="capability" defaultValue={params.capability ?? ""} placeholder="Capability" className={field} />
      </label>
      <button type="submit" className={button.primary}>
        <Filter aria-hidden className="size-4" />
        Lọc
      </button>
    </Form>
  );
}

async function MessageList({ searchParams }: { searchParams: Promise<Params> }) {
  await connection();
  const raw = await searchParams;
  const params = Object.fromEntries(
    (["direction", "status", "peer", "capability"] as const).map((k) => [k, first(raw[k])]).filter(([, v]) => v),
  );
  const page = Math.max(1, Number.parseInt(first(raw.page) || "1", 10) || 1);

  let data: MessagePage;
  try {
    data = await api.messages({ ...params, page, page_size: PAGE_SIZE });
  } catch (error) {
    if (error instanceof ApiUnreachable) {
      return (
        <>
          <Filters params={params} />
          <ApiUnreachableNotice />
        </>
      );
    }
    throw error;
  }
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const href = (p: number) => `/messages?${new URLSearchParams({ ...params, page: String(p) })}`;

  return (
    <>
      <Filters params={params} />
      <Panel
        id="messages-title"
        icon={Inbox}
        title={`${data.total.toLocaleString("vi-VN")} message, mới nhất trước`}
        bodyClassName=""
      >
        {data.items.length === 0 ? (
          <EmptyState icon={Inbox}>
            Chưa có message nào khớp. Gửi một câu hỏi ở trang Hỏi agent để tạo message giữa các agent.
          </EmptyState>
        ) : (
          <ol className="divide-y divide-line">
            {data.items.map((m) => (
              <MessageRow key={m.message_id} message={m} />
            ))}
          </ol>
        )}
        <Pagination page={page} pages={pages} href={href} />
      </Panel>
    </>
  );
}

function MessageRow({ message: m }: { message: MessageOut }) {
  const outbound = m.direction === "outbound";
  const DirectionIcon = outbound ? ArrowUpRight : ArrowDownLeft;
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3 hover:bg-panel">
          <span
            className={`grid size-8 shrink-0 place-items-center rounded-lg ${
              outbound ? "bg-violet-soft text-violet" : "bg-action-soft text-action"
            }`}
          >
            <DirectionIcon aria-hidden className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm">
              <span className="font-semibold">{outbound ? `Gửi tới ${m.to_agent}` : `Nhận từ ${m.from_agent}`}</span>
              <span className="text-muted">
                {" "}
                {m.type}
                {m.attempts > 1 && `, ${m.attempts} lần thử`}
              </span>
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
              {formatDateTime(m.created_at)}
              {m.capability && <Badge tone="blue">{m.capability}</Badge>}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1">
            <Badge tone={STATUS_TONE[m.status] ?? "slate"} dot>
              {STATUS_LABEL[m.status] ?? m.status}
            </Badge>
            {m.latency_ms !== null && <span className="text-xs text-muted tabular-nums">{m.latency_ms} ms</span>}
          </span>
          <ChevronRight aria-hidden className="size-4 shrink-0 text-muted transition-transform group-open:rotate-90" />
        </summary>
        <div className="flex flex-col gap-2 border-t border-line bg-panel px-5 py-4 text-sm sm:pl-16">
          {m.error && <p className="font-medium text-danger">{m.error}</p>}
          <p className="text-xs text-muted">
            message_id <code className="text-ink">{m.message_id}</code>
            {m.reply_to && (
              <>
                , trả lời cho <code className="text-ink">{m.reply_to}</code>
              </>
            )}
          </p>
          <pre className="max-h-64 overflow-auto rounded-lg bg-sidebar p-3 text-xs text-[#cfd8ee]">
            {JSON.stringify(m.payload, null, 2)}
          </pre>
          <Link href={`/traces/${m.trace_id}`} className={`${button.link} self-start`}>
            <Waypoints aria-hidden className="size-4" />
            Xem toàn bộ trace
          </Link>
        </div>
      </details>
    </li>
  );
}
