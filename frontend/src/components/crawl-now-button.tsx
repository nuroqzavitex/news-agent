"use client";

import { RefreshCw } from "lucide-react";
import { useActionState } from "react";

import { crawlNow, type CrawlState } from "@/app/news/actions";
import { button } from "@/components/ui";

export function CrawlNowButton() {
  const [state, action, pending] = useActionState<CrawlState>(crawlNow, null);
  return (
    <form action={action} className="flex items-center gap-3">
      <p role="status" className={`text-sm ${state?.ok === false ? "text-warn" : "text-muted"}`}>
        {state?.message}
      </p>
      <button
        type="submit"
        disabled={pending}
        className={button.secondary}
      >
        <RefreshCw aria-hidden className={`size-4 ${pending ? "animate-spin" : ""}`} />
        {pending ? "Đang gửi yêu cầu" : "Thu thập ngay"}
      </button>
    </form>
  );
}
