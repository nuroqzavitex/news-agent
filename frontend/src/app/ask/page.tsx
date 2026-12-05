import { MessagesSquare } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/ui";

import { AskForm } from "./ask-form";

export const metadata: Metadata = { title: "Hỏi agent" };

export default function AskPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={MessagesSquare}
        title="Hỏi agent"
        description="Agent chia câu hỏi thành các việc nhỏ, gọi song song agent tin tức, tài chính, thời tiết rồi ghép câu trả lời."
      />
      <AskForm />
    </div>
  );
}
