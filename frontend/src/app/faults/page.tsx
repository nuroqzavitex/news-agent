import { Bot, Container, FlaskConical, LogOut, Server, ShieldOff, Terminal } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { ApiUnreachableNotice } from "@/components/api-error";
import { Alert, Badge, button, EmptyState, IconChip, PageHeader, Panel } from "@/components/ui";
import { AdminUnauthorized, adminJson } from "@/lib/admin";
import { ApiUnreachable, type FaultState, type MockAgentState } from "@/lib/api";

import { logout } from "../login/actions";
import { AgentFaultsForm, MockFaultForm } from "./fault-forms";

export const metadata: Metadata = { title: "Fault lab" };

const CONTAINER_FAULTS = [
  { what: "Crawler chết", command: "docker compose stop crawler", see: "Sau 30 phút /health báo crawler cũ; tìm tin vẫn trả bài đã có kèm freshness." },
  { what: "Processor chết giữa chừng", command: "docker compose kill processor", see: "Chạy lại thì message chưa xử lý được nhận lại, không có bài trùng." },
  { what: "Mock agent tắt hẳn", command: "docker compose stop mock-finance-a mock-finance-b", see: "Câu hỏi về cổ phiếu vẫn được trả lời, nhưng báo thiếu giá." },
];

export default function FaultsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={FlaskConical}
        title="Fault lab"
        description={
          <>
            Bật lỗi giả lập theo bảng §9 của spec, rồi hỏi agent ở trang{" "}
            <Link href="/ask" className="font-medium text-action hover:underline">
              Hỏi agent
            </Link>{" "}
            và xem trace để thấy retry, failover và fallback.
          </>
        }
        actions={
          <form action={logout}>
            <button type="submit" className={button.secondary}>
              <LogOut aria-hidden className="size-4" />
              Đăng xuất
            </button>
          </form>
        }
      />
      <Suspense fallback={<div aria-hidden className="h-96 animate-pulse rounded-xl bg-line/60" />}>
        <Lab />
      </Suspense>
    </div>
  );
}

async function Lab() {
  await connection();
  let faults: FaultState;
  let mocks: MockAgentState[];
  try {
    [faults, mocks] = await Promise.all([
      adminJson<FaultState>("/api/v1/admin/faults"),
      adminJson<MockAgentState[]>("/api/v1/admin/mocks"),
    ]);
  } catch (error) {
    if (error instanceof AdminUnauthorized) redirect("/login?next=/faults");
    if (error instanceof ApiUnreachable) return <ApiUnreachableNotice />;
    throw error;
  }

  return (
    <>
      {!faults.enabled && (
        <Alert icon={ShieldOff} tone="amber">
          Lỗi giả lập đang tắt (FAULTS_ENABLED=false). Bật trong .env khi cần demo.
        </Alert>
      )}
      <Panel
        id="self-title"
        icon={Server}
        title="Agent này và hạ tầng nó dùng"
        actions={
          <Badge tone={faults.active.length ? "amber" : "green"} dot>
            {faults.active.length ? `Đang bật ${faults.active.length} lỗi` : "Không có lỗi nào"}
          </Badge>
        }
      >
        <AgentFaultsForm config={faults.config} enabled={faults.enabled} />
      </Panel>

      <Panel id="mocks-title" icon={Bot} title="Agent giả lập của nhóm khác" bodyClassName="">
        {mocks.length === 0 ? (
          <EmptyState icon={Bot}>
            Chưa có mock agent nào. Chạy với COMPOSE_PROFILES=mock và LOCAL_REGISTRY_FILE=local_registry.mock.yaml.
          </EmptyState>
        ) : (
          <div className="divide-y divide-line">
            {mocks.map((m) => (
              <MockFaultForm key={m.agent_id} mock={m} enabled={faults.enabled} />
            ))}
          </div>
        )}
      </Panel>

      <Panel id="containers-title" icon={Container} title="Lỗi ở mức container" bodyClassName="">
        <p className="border-b border-line px-5 py-3 text-sm text-muted">
          Dashboard không điều khiển Docker; chạy các lệnh này ở thư mục gốc dự án.
        </p>
        <ul className="divide-y divide-line">
          {CONTAINER_FAULTS.map((f) => (
            <li key={f.what} className="flex gap-3 px-5 py-4">
              <IconChip icon={Terminal} tone="slate" size="sm" />
              <div className="min-w-0">
                <p className="text-sm font-semibold">{f.what}</p>
                <code className="mt-1.5 inline-block rounded-md bg-sidebar px-2 py-1 font-mono text-xs text-[#cfd8ee]">
                  $ {f.command}
                </code>
                <p className="mt-1.5 text-xs text-muted">{f.see}</p>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
