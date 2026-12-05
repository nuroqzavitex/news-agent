import { Clock, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";

import { Badge, SourceBadge } from "@/components/ui";
import type { SearchHit } from "@/lib/api";
import { formatPublished, SENTIMENT_LABEL } from "@/lib/format";

export function ArticleList({
  items,
  sourceNames,
  now,
}: {
  items: SearchHit[];
  sourceNames: Record<string, string>;
  now: Date;
}) {
  return (
    <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-[0_1px_2px_rgba(15,26,46,0.04)]">
      {items.map((hit) => (
        <li key={hit.id}>
          <Link href={`/news/${hit.id}`} className="group block px-5 py-4 hover:bg-panel">
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <SourceBadge code={hit.source} name={sourceNames[hit.source] ?? hit.source} />
              {hit.published_at && (
                <span className="inline-flex items-center gap-1">
                  <Clock aria-hidden className="size-3.5" />
                  <time dateTime={hit.published_at}>{formatPublished(hit.published_at, now)}</time>
                </span>
              )}
              {hit.sentiment && SENTIMENT_LABEL[hit.sentiment] && (
                <Badge tone={hit.sentiment === "positive" ? "green" : "red"}>
                  {hit.sentiment === "positive" ? (
                    <TrendingUp aria-hidden className="size-3.5" />
                  ) : (
                    <TrendingDown aria-hidden className="size-3.5" />
                  )}
                  {SENTIMENT_LABEL[hit.sentiment]}
                </Badge>
              )}
            </p>
            <h3 className="mt-2 max-w-[70ch] font-serif text-xl leading-snug font-semibold text-pretty group-hover:text-action">
              {hit.title}
            </h3>
            {hit.snippet && (
              <p className="mt-1 line-clamp-2 max-w-[80ch] text-sm leading-relaxed text-muted">{hit.snippet}</p>
            )}
          </Link>
        </li>
      ))}
    </ol>
  );
}
