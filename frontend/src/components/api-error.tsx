import { PlugZap } from "lucide-react";

import { Alert } from "@/components/ui";
import { API_BASE } from "@/lib/api";

export function ApiUnreachableNotice() {
  return (
    <Alert icon={PlugZap} tone="red">
      <p className="font-semibold">Không kết nối được agent-api tại {API_BASE}.</p>
      <p className="mt-1 text-muted">
        Chạy <code className="rounded bg-surface px-1 py-0.5">docker compose up -d</code> ở thư mục gốc, rồi tải lại
        trang.
      </p>
    </Alert>
  );
}
