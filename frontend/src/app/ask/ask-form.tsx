"use client";

import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CircleCheck,
  CircleDashed,
  CircleX,
  CloudSun,
  Database,
  Flame,
  History,
  LineChart,
  Loader2,
  type LucideIcon,
  Newspaper,
  Search,
  Send,
  Smile,
} from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import { askAgent, type AskState } from "@/app/ask/actions";
import { Alert, Badge, button, IconChip, type Tone } from "@/components/ui";
import type { AskResult, StepResult } from "@/lib/api";

const EXAMPLES = [
  "Tin tức ảnh hưởng thế nào tới cổ phiếu TCB tuần này?",
  "Giá vàng hôm nay thế nào?",
  "Thời tiết ở Đà Nẵng thế nào?",
  "Hôm nay có tin gì nổi bật?",
];

const CAPABILITY_LABEL: Record<string, string> = {
  news_summary: "Tóm tắt tin",
  news_search: "Tìm tin",
  sentiment: "Sắc thái tin",
  trending_topics: "Chủ đề nổi bật",
  stock_price: "Giá cổ phiếu",
  weather: "Thời tiết",
};

const CAPABILITY_ICON: Record<string, { icon: LucideIcon; tone: Tone }> = {
  news_summary: { icon: Newspaper, tone: "blue" },
  news_search: { icon: Search, tone: "blue" },
  sentiment: { icon: Smile, tone: "violet" },
  trending_topics: { icon: Flame, tone: "amber" },
  stock_price: { icon: LineChart, tone: "green" },
  weather: { icon: CloudSun, tone: "teal" },
};

const STATUS: Record<StepResult["status"], { label: string; tone: Tone; icon: LucideIcon }> = {
  ok: { label: "Có kết quả", tone: "green", icon: CircleCheck },
  memory: { label: "Từ bộ nhớ, còn hạn", tone: "teal", icon: Database },
  stale: { label: "Dữ liệu cũ", tone: "amber", icon: History },
  failed: { label: "Các agent đều lỗi", tone: "red", icon: CircleX },
  missing: { label: "Không có agent cung cấp", tone: "slate", icon: CircleDashed },
};

export function AskForm() {
  const [state, action, pending] = useActionState<AskState, FormData>(askAgent, { result: null, error: null });
  return (
    <div className="flex flex-col gap-6">
      <form
        action={action}
        className="rounded-2xl border border-line bg-surface p-5 shadow-[0_1px_2px_rgba(15,26,46,0.04)] focus-within:border-action/60 focus-within:ring-4 focus-within:ring-action/10"
      >
        <label htmlFor="question" className="sr-only">
          Câu hỏi
        </label>
        <textarea
          id="question"
          name="question"
          rows={3}
          required
          maxLength={1000}
          defaultValue={state.result?.question}
          placeholder={EXAMPLES[0]}
          className="w-full resize-none bg-transparent text-lg leading-relaxed placeholder:text-muted/70 focus:outline-none"
        />
        <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t border-line pt-4">
          <div className="flex flex-wrap gap-2">
            <span className="w-full text-xs font-medium text-muted">Thử nhanh</span>
            {EXAMPLES.slice(1).map((example) => (
              <button
                key={example}
                type="submit"
                name="question"
                value={example}
                disabled={pending}
                formNoValidate
                className="rounded-full border border-line bg-panel px-3 py-1.5 text-sm hover:border-action/50 hover:bg-action-soft hover:text-action disabled:opacity-60"
              >
                {example}
              </button>
            ))}
          </div>
          <button type="submit" disabled={pending} className={button.primary}>
            {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Send aria-hidden className="size-4" />}
            {pending ? "Đang hỏi các agent" : "Gửi câu hỏi"}
          </button>
        </div>
      </form>

      {state.error && (
        <Alert icon={AlertTriangle} tone="red">
          {state.error}
        </Alert>
      )}
      {state.result && <Answer result={state.result} />}
    </div>
  );
}

function Answer({ result }: { result: AskResult }) {
  return (
    <section aria-label="Câu trả lời" className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]" aria-live="polite">
      <div className="flex flex-col gap-4">
        <div className="rounded-2xl border border-line bg-surface p-6 shadow-[0_1px_2px_rgba(15,26,46,0.04)]">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-action to-violet text-white">
              <Bot aria-hidden className="size-5" />
            </span>
            <div>
              <p className="text-sm font-semibold">News Agent trả lời</p>
              <p className="text-xs text-muted">
                {result.generated_by === "template" ? "Ghép từ kết quả các agent, chưa dùng LLM" : `Viết bởi ${result.generated_by}`}
              </p>
            </div>
          </div>
          <p className="mt-4 leading-[1.75] whitespace-pre-line">{result.answer}</p>
        </div>

        {(result.partial || result.has_conflict || result.has_stale_data) && (
          <Alert icon={AlertTriangle} tone="amber">
            <ul className="flex flex-col gap-1">
              {result.partial && <li>Câu trả lời chưa đầy đủ: thiếu {result.missing.map(labelOf).join(", ")}.</li>}
              {result.has_conflict && <li>Các agent báo số liệu khác nhau, xem chi tiết ở từng bước.</li>}
              {result.has_stale_data && <li>Một phần dữ liệu đã hết hạn và không làm mới được.</li>}
            </ul>
          </Alert>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">{result.steps.length} bước, {result.agents.length} agent tham gia</h2>
          <Link href={`/traces/${result.trace_id}`} className={button.link}>
            Xem trace <ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
        <ol className="flex flex-col gap-2.5">
          {result.steps.map((step) => (
            <StepCard key={`${step.capability}-${JSON.stringify(step.request)}`} step={step} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function labelOf(capability: string): string {
  return CAPABILITY_LABEL[capability] ?? capability;
}

function StepCard({ step }: { step: StepResult }) {
  const status = STATUS[step.status];
  const look = CAPABILITY_ICON[step.capability] ?? { icon: Bot, tone: "slate" as Tone };
  const conflicts = step.conflicts ?? [];
  const StatusIcon = status.icon;
  return (
    <li className="flex gap-3 rounded-xl border border-line bg-surface p-3.5 shadow-[0_1px_2px_rgba(15,26,46,0.04)]">
      <IconChip icon={look.icon} tone={look.tone} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">{labelOf(step.capability)}</p>
          <span className="text-xs text-muted tabular-nums">{(step.latency_ms ?? 0).toLocaleString("vi-VN")} ms</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <Badge tone={status.tone}>
            <StatusIcon aria-hidden className="size-3.5" />
            {status.label}
          </Badge>
          {(step.agents ?? []).map((agent) => (
            <Badge key={agent}>{agent}</Badge>
          ))}
        </div>
        {step.error && <p className="mt-1.5 text-xs break-words text-muted">{step.error}</p>}
        {conflicts.map((conflict) => (
          <p key={conflict.agent} className="mt-1.5 text-xs text-warn">
            {conflict.agent} báo khác: {describe(conflict.data)}
          </p>
        ))}
      </div>
    </li>
  );
}

function describe(data: Record<string, unknown>): string {
  if (typeof data.price === "number") return `${data.price.toLocaleString("vi-VN")} ${data.currency ?? ""}`.trim();
  return JSON.stringify(data);
}
