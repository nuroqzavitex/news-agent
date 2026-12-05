import { Newspaper, SearchX, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { ApiUnreachableNotice } from "@/components/api-error";
import { ArticleList } from "@/components/article-list";
import { SearchForm } from "@/components/search-form";
import { Alert, EmptyState, PageHeader, Pagination } from "@/components/ui";
import { api, ApiUnreachable, type SearchResult, type SourceOut } from "@/lib/api";

export const metadata: Metadata = { title: "Tin tức" };

const PAGE_SIZE = 20;

type Params = { q?: string; source?: string; sentiment?: string; mode?: string; page?: string };

const MODES = ["hybrid", "keyword", "semantic"];
const SENTIMENTS = ["positive", "neutral", "negative"];

export default function NewsPage({ searchParams }: PageProps<"/news">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Newspaper}
        title="Tin tức"
        description={
          <>
            Tin agent thu thập từ 6 báo, cũng là dữ liệu agent dùng để trả lời agent khác. Tình hình thu thập theo giờ ở{" "}
            <Link href="/" className="font-medium text-action hover:underline">
              trang Tổng quan
            </Link>
            .
          </>
        }
      />
      <Suspense fallback={<SearchForm />}>
        <SearchSection searchParams={searchParams as Promise<Params>} />
      </Suspense>
    </div>
  );
}

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

async function SearchSection({ searchParams }: { searchParams: Promise<Params> }) {
  await connection();
  const params = await searchParams;
  const q = first(params.q);
  const source = first(params.source);
  const sentiment = SENTIMENTS.includes(first(params.sentiment)) ? first(params.sentiment) : "";
  const mode = MODES.includes(first(params.mode)) ? first(params.mode) : "hybrid";
  const page = Math.max(1, Number.parseInt(first(params.page) || "1", 10) || 1);

  let result: SearchResult;
  let sources: SourceOut[];
  try {
    [result, sources] = await Promise.all([
      api.articles({
        q: q || undefined,
        source: source || undefined,
        sentiment: sentiment || undefined,
        mode,
        page,
        page_size: PAGE_SIZE,
      }),
      api.sources(),
    ]);
  } catch (error) {
    if (!(error instanceof ApiUnreachable)) throw error;
    return (
      <section className="flex flex-col gap-5">
        <SearchForm q={q} source={source} sentiment={sentiment} mode={mode} />
        <ApiUnreachableNotice />
      </section>
    );
  }

  const sourceNames = Object.fromEntries(sources.map((s) => [s.code, s.name]));
  const pages = Math.max(1, Math.ceil(result.count / PAGE_SIZE));
  const pageHref = (p: number) => {
    const search = new URLSearchParams({
      ...(q && { q }),
      ...(source && { source }),
      ...(sentiment && { sentiment }),
      ...(mode !== "hybrid" && { mode }),
      page: String(p),
    });
    return `/news?${search}`;
  };

  return (
    <section aria-labelledby="results-title" className="flex flex-col gap-5">
      <SearchForm q={q} source={source} sentiment={sentiment} mode={mode} sources={sources} />

      <h2 id="results-title" className="text-sm font-medium text-muted">
        {q
          ? `${result.count.toLocaleString("vi-VN")} bài khớp với “${q}”`
          : `${result.count.toLocaleString("vi-VN")} bài, mới nhất trước`}
        {source && ` trên ${sourceNames[source] ?? source}`}
      </h2>

      {q && mode !== "keyword" && result.mode_used === "keyword" && (
        <Alert icon={Sparkles} tone="violet">
          Tìm theo ý nghĩa chưa sẵn sàng vì agent chưa có embedding, nên kết quả dưới đây chỉ khớp theo từ khóa.
        </Alert>
      )}

      {result.results.length > 0 ? (
        <ArticleList items={result.results} sourceNames={sourceNames} now={new Date()} />
      ) : (
        <div className="rounded-xl border border-dashed border-line bg-surface">
          <EmptyState icon={SearchX}>
            {q
              ? "Không có bài nào khớp. Thử từ khóa ngắn hơn hoặc bỏ lọc theo báo."
              : "Chưa có bài nào. Bấm “Thu thập ngay” ở trang Tổng quan, bài đầu tiên sẽ xuất hiện sau khoảng một phút."}
          </EmptyState>
        </div>
      )}

      {pages > 1 && (
        <div className="rounded-xl border border-line bg-surface">
          <Pagination page={page} pages={pages} href={pageHref} className="" />
        </div>
      )}
    </section>
  );
}
