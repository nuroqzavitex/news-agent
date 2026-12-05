import { Search } from "lucide-react";
import Form from "next/form";

import { button, field } from "@/components/ui";
import type { SourceOut } from "@/lib/api";

export function SearchForm({
  q = "",
  source = "",
  sentiment = "",
  mode = "hybrid",
  sources = [],
}: {
  q?: string;
  source?: string;
  sentiment?: string;
  mode?: string;
  sources?: SourceOut[];
}) {
  return (
    <Form
      action="/news"
      role="search"
      className="grid gap-3 rounded-xl border border-line bg-surface p-4 shadow-[0_1px_2px_rgba(15,26,46,0.04)] sm:grid-cols-[1fr_auto]"
    >
      <label className="relative">
        <span className="sr-only">Từ khóa</span>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" />
        <input
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Tìm tin, có dấu hay không dấu đều được: giá vàng, gia vang"
          className={`${field} py-3 pl-10`}
        />
      </label>
      <button type="submit" className={`${button.primary} px-6`}>
        <Search aria-hidden className="size-4" />
        Tìm
      </button>
      <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
        <label>
          <span className="sr-only">Báo</span>
          <select name="source" defaultValue={source} className={field}>
            <option value="">Tất cả các báo</option>
            {sources.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Sắc thái</span>
          <select name="sentiment" defaultValue={sentiment} className={field}>
            <option value="">Mọi sắc thái</option>
            <option value="positive">Tin tích cực</option>
            <option value="neutral">Tin trung lập</option>
            <option value="negative">Tin tiêu cực</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Cách tìm</span>
          <select name="mode" defaultValue={mode} className={field}>
            <option value="hybrid">Tìm theo từ khóa và ý nghĩa</option>
            <option value="keyword">Chỉ theo từ khóa</option>
            <option value="semantic">Chỉ theo ý nghĩa</option>
          </select>
        </label>
      </div>
    </Form>
  );
}
