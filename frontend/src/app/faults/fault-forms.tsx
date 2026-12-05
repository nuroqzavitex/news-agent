"use client";

import { Activity, BrainCircuit, Eye, KeyRound, type LucideIcon, RotateCcw, Zap } from "lucide-react";
import { useActionState } from "react";

import { Badge, button, field } from "@/components/ui";

import type { FaultConfig, MockAgentState } from "@/lib/api";

import { type FaultFormState, updateAgentFaults, updateMockFault } from "./actions";

const initial: FaultFormState = { message: null, error: null };
const input = `${field} py-2`;

const SWITCHES: { name: keyof FaultConfig; label: string; effect: string; icon: LucideIcon }[] = [
  {
    name: "llm_down",
    icon: BrainCircuit,
    label: "Gemini không phản hồi",
    effect: "Tóm tắt chuyển sang trích câu đầu, sentiment dùng từ điển, /health báo Gemini lỗi.",
  },
  {
    name: "registry_down",
    icon: Activity,
    label: "Registry không phản hồi",
    effect: "Agent tìm agent khác trong bộ nhớ đệm; trace có sự kiện registry.fallback_cache.",
  },
  {
    name: "identity_down",
    icon: KeyRound,
    label: "Identity không phản hồi",
    effect: "Token đã kiểm tra trong 60 giây qua vẫn được nhận, token lạ bị từ chối.",
  },
  {
    name: "tracer_down",
    icon: Eye,
    label: "Observability không phản hồi",
    effect: "Trace vẫn được ghi vào cơ sở dữ liệu của agent; /health báo Observability lỗi.",
  },
];

function Feedback({ state }: { state: FaultFormState }) {
  return (
    <p role="status" className={`text-sm font-medium ${state.error ? "text-danger" : "text-ok"}`}>
      {state.error ?? state.message}
    </p>
  );
}

export function AgentFaultsForm({ config, enabled }: { config: FaultConfig; enabled: boolean }) {
  const [state, action, pending] = useActionState(updateAgentFaults, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <fieldset disabled={!enabled || pending} className="flex flex-col gap-4">
        <legend className="sr-only">Lỗi giả lập của agent này</legend>
        <div className="grid gap-3 md:grid-cols-2">
          {SWITCHES.map((s) => {
            const Icon = s.icon;
            return (
              <label
                key={s.name}
                className="flex cursor-pointer gap-3 rounded-xl border border-line p-3.5 hover:bg-panel has-[:checked]:border-warn/60 has-[:checked]:bg-warn-soft"
              >
                <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted" />
                <span className="flex-1">
                  <span className="block text-sm font-semibold">{s.label}</span>
                  <span className="mt-0.5 block text-xs text-muted">{s.effect}</span>
                </span>
                <input
                  type="checkbox"
                  name={s.name}
                  defaultChecked={Boolean(config[s.name])}
                  className="peer sr-only"
                />
                <span
                  aria-hidden
                  className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-line transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-warn peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-action"
                />
              </label>
            );
          })}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Agent này trả lời chậm (giây)
            <input
              name="inbound_delay_s"
              type="number"
              min={0}
              max={60}
              step={0.5}
              defaultValue={config.inbound_delay_s ?? 0}
              className={`mt-1 block w-full ${input}`}
            />
            <span className="mt-1 block text-xs font-normal text-muted">Agent khác gọi tới sẽ bị timeout và phải retry.</span>
          </label>
          <label className="text-sm font-medium">
            Agent này trả lỗi
            <select
              name="inbound_fail_status"
              defaultValue={config.inbound_fail_status ?? ""}
              className={`mt-1 block w-full ${input}`}
            >
              <option value="">Không</option>
              <option value="500">HTTP 500</option>
              <option value="503">HTTP 503</option>
            </select>
            <span className="mt-1 block text-xs font-normal text-muted">Agent khác gọi tới sẽ chuyển sang agent dự phòng.</span>
          </label>
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={!enabled || pending} className={button.primary}>
          <Zap aria-hidden className="size-4" />
          Áp dụng
        </button>
        <button type="submit" name="intent" value="reset" disabled={!enabled || pending} className={button.secondary}>
          <RotateCcw aria-hidden className="size-4" />
          Tắt tất cả
        </button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function MockFaultForm({ mock, enabled }: { mock: MockAgentState; enabled: boolean }) {
  const [state, action, pending] = useActionState(updateMockFault, initial);
  const fault = mock.fault;
  const active = fault && (fault.delay_s || fault.fail_status);
  return (
    <form action={action} className="grid gap-x-6 gap-y-3 px-5 py-4 sm:grid-cols-[15rem_1fr]">
      <div>
        <p className="font-semibold">{mock.agent_id}</p>
        <p className="mt-1">
          <Badge tone={!mock.reachable ? "red" : active ? "amber" : "green"} dot>
            {!mock.reachable
              ? "Không kết nối được"
              : active
                ? `${fault?.delay_s ? `chậm ${fault.delay_s} giây` : ""}${fault?.delay_s && fault?.fail_status ? ", " : ""}${fault?.fail_status ? `trả HTTP ${fault.fail_status}` : ""}`
                : "Bình thường"}
          </Badge>
        </p>
        <p className="mt-1 text-xs text-muted">{mock.capabilities.join(", ")}</p>
      </div>
      <fieldset disabled={!enabled || !mock.reachable || pending} className="flex flex-wrap items-end gap-3">
        <legend className="sr-only">Lỗi giả lập của {mock.agent_id}</legend>
        <input type="hidden" name="agent_id" value={mock.agent_id} />
        <label className="text-xs text-muted">
          Chậm (giây)
          <input name="delay_s" type="number" min={0} max={60} step={0.5} defaultValue={fault?.delay_s ?? 0} className={`mt-1 block !w-24 ${input}`} />
        </label>
        <label className="text-xs text-muted">
          Trả lỗi
          <select name="fail_status" defaultValue={fault?.fail_status ?? ""} className={`mt-1 block !w-auto ${input}`}>
            <option value="">Không</option>
            <option value="500">HTTP 500</option>
            <option value="503">HTTP 503</option>
          </select>
        </label>
        <label className="text-xs text-muted">
          Số lần lỗi
          <input name="fail_times" type="number" min={1} max={100} placeholder="mãi mãi" defaultValue={fault?.fail_times ?? ""} className={`mt-1 block !w-24 ${input}`} />
        </label>
        <button type="submit" className={button.secondary}>
          <Zap aria-hidden className="size-4" />
          Áp dụng
        </button>
        <button type="submit" name="intent" value="reset" className={`${button.link} px-2 py-2 disabled:opacity-60`}>
          <RotateCcw aria-hidden className="size-4" />
          Về bình thường
        </button>
      </fieldset>
      <div className="sm:col-start-2">
        <Feedback state={state} />
      </div>
    </form>
  );
}
