import { ArrowLeft, Clock, Copy, ExternalLink, FileWarning } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { ApiUnreachableNotice } from "@/components/api-error";
import { Alert, Badge, button, SourceBadge } from "@/components/ui";
import { api, ApiUnreachable, type ArticleDetail } from "@/lib/api";
import { formatDateTime, SENTIMENT_LABEL } from "@/lib/format";

export default function ArticlePage({ params }: PageProps<"/news/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/news" className={`${button.link} self-start`}>
        <ArrowLeft aria-hidden className="size-4" />
        Về danh sách tin
      </Link>
      <Suspense fallback={<div aria-hidden className="h-96 animate-pulse rounded-xl bg-line/60" />}>
        <Article params={params} />
      </Suspense>
    </div>
  );
}

async function Article({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  let article: ArticleDetail | null;
  let sourceName: string;
  try {
    article = await api.article(id);
    if (!article) notFound();
    const sources = await api.sources();
    sourceName = sources.find((s) => s.code === article!.source)?.name ?? article.source;
  } catch (error) {
    if (error instanceof ApiUnreachable) return <ApiUnreachableNotice />;
    throw error;
  }

  const paragraphs = (article.content ?? "").split("\n").filter(Boolean);

  return (
    <article className="rounded-2xl border border-line bg-surface px-6 py-8 shadow-[0_1px_2px_rgba(15,26,46,0.04)] sm:px-12 sm:py-10">
      <div className="mx-auto max-w-[68ch]">
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <SourceBadge code={article.source} name={sourceName} />
          {article.published_at && (
            <span className="inline-flex items-center gap-1">
              <Clock aria-hidden className="size-3.5" />
              {formatDateTime(article.published_at)}
            </span>
          )}
          {article.sentiment_label && SENTIMENT_LABEL[article.sentiment_label] && (
            <Badge tone={article.sentiment_label === "positive" ? "green" : "red"}>
              {SENTIMENT_LABEL[article.sentiment_label]}
            </Badge>
          )}
        </p>
        <h1 className="mt-4 font-serif text-4xl leading-tight font-semibold tracking-tight text-balance">{article.title}</h1>
        {article.summary && (
          <p className="mt-5 border-l-4 border-action pl-4 text-lg leading-relaxed font-medium">{article.summary}</p>
        )}

        {article.duplicate_of && (
          <div className="mt-6">
            <Alert icon={Copy} tone="slate">
              Nội dung gần như trùng với{" "}
              <Link href={`/news/${article.duplicate_of}`} className="font-medium text-action hover:underline">
                một bài đã lưu trước đó
              </Link>
              , nên bài này không xuất hiện trong kết quả tìm kiếm.
            </Alert>
          </div>
        )}

        {paragraphs.length > 0 ? (
          <div className="mt-7 flex flex-col gap-4 font-serif text-[19px] leading-[1.7]">
            {paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        ) : (
          <div className="mt-7">
            <Alert icon={FileWarning} tone="amber">
              Agent chỉ lưu được phần tóm tắt từ RSS, không tải được toàn văn bài này. Đọc đầy đủ trên trang gốc.
            </Alert>
          </div>
        )}

        <div className="mt-10 flex flex-wrap items-center gap-3 border-t border-line pt-5 text-sm">
          <a href={article.url} target="_blank" rel="noreferrer" className={button.primary}>
            Đọc bài gốc trên {sourceName}
            <ExternalLink aria-hidden className="size-4" />
          </a>
          <span className="text-muted">Thu thập lúc {formatDateTime(article.crawled_at)}</span>
        </div>
      </div>
    </article>
  );
}
