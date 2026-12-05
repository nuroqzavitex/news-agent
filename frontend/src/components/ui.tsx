import type { LucideIcon } from "lucide-react";
import Link from "next/link";

/** Shared building blocks so every page has the same panels, headers, badges and buttons. */

export type Tone = "blue" | "violet" | "teal" | "amber" | "green" | "red" | "slate";

const TONE: Record<Tone, { chip: string; badge: string; dot: string }> = {
  blue: { chip: "bg-action-soft text-action", badge: "bg-action-soft text-action", dot: "bg-action" },
  violet: { chip: "bg-violet-soft text-violet", badge: "bg-violet-soft text-violet", dot: "bg-violet" },
  teal: { chip: "bg-teal-soft text-teal", badge: "bg-teal-soft text-teal", dot: "bg-teal" },
  amber: { chip: "bg-warn-soft text-warn", badge: "bg-warn-soft text-warn", dot: "bg-warn" },
  green: { chip: "bg-ok-soft text-ok", badge: "bg-ok-soft text-ok", dot: "bg-ok" },
  red: { chip: "bg-danger-soft text-danger", badge: "bg-danger-soft text-danger", dot: "bg-danger" },
  slate: { chip: "bg-panel text-muted", badge: "bg-panel text-muted ring-1 ring-line ring-inset", dot: "bg-muted" },
};

export const button = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-lg bg-action px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-action-strong disabled:opacity-60",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-lg border border-line bg-surface px-3.5 py-2 text-sm font-medium text-ink hover:border-muted/60 hover:bg-panel disabled:opacity-60",
  link: "inline-flex items-center gap-1.5 text-sm font-medium text-action hover:underline",
};

export const field =
  "w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-muted/80 focus:border-action focus:outline-none focus:ring-2 focus:ring-action/15";

export function PageHeader({
  icon: Icon,
  title,
  description,
  actions,
}: {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-start gap-3.5">
        <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-sidebar text-white shadow-sm">
          <Icon aria-hidden className="size-5" />
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {description && <p className="mt-1 max-w-[70ch] text-sm text-muted">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({
  title,
  icon: Icon,
  actions,
  children,
  className = "",
  bodyClassName = "p-5",
  id,
}: {
  title?: React.ReactNode;
  icon?: LucideIcon;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}) {
  return (
    <section
      aria-labelledby={title && id ? id : undefined}
      className={`overflow-hidden rounded-xl border border-line bg-surface shadow-[0_1px_2px_rgba(15,26,46,0.04)] ${className}`}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 id={id} className="flex items-center gap-2 text-sm font-semibold">
            {Icon && <Icon aria-hidden className="size-4 text-muted" />}
            {title}
          </h2>
          {actions}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function IconChip({ icon: Icon, tone = "blue", size = "md" }: { icon: LucideIcon; tone?: Tone; size?: "sm" | "md" }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-lg ${TONE[tone].chip} ${size === "sm" ? "size-8" : "size-10"}`}>
      <Icon aria-hidden className={size === "sm" ? "size-4" : "size-5"} />
    </span>
  );
}

export function StatTile({
  icon,
  tone,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  tone: Tone;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex items-start gap-3.5 rounded-xl border border-line bg-surface p-4 shadow-[0_1px_2px_rgba(15,26,46,0.04)]">
      <IconChip icon={icon} tone={tone} />
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted">{label}</p>
        <p className="mt-0.5 text-2xl font-bold tracking-tight">{value}</p>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
    </div>
  );
}

export function Badge({ tone = "slate", children, dot = false }: { tone?: Tone; children: React.ReactNode; dot?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONE[tone].badge}`}>
      {dot && <span aria-hidden className={`size-1.5 rounded-full ${TONE[tone].dot}`} />}
      {children}
    </span>
  );
}

export function Alert({
  icon: Icon,
  tone = "amber",
  children,
}: {
  icon: LucideIcon;
  tone?: Tone;
  children: React.ReactNode;
}) {
  return (
    <div role="alert" className={`flex items-start gap-3 rounded-xl px-4 py-3 text-sm ${TONE[tone].chip}`}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="text-ink">{children}</div>
    </div>
  );
}

export function EmptyState({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center text-sm text-muted">
      <span className="grid size-12 place-items-center rounded-full bg-panel">
        <Icon aria-hidden className="size-6" />
      </span>
      <div className="max-w-md">{children}</div>
    </div>
  );
}

/** Each newspaper gets a fixed colour, so the eye can follow one source down a list. */
const SOURCE_TONE: Record<string, Tone> = {
  vnexpress: "violet",
  tuoitre: "blue",
  thanhnien: "teal",
  dantri: "green",
  vietnamnet: "amber",
  cafef: "red",
};

export function SourceBadge({ code, name }: { code: string; name: string }) {
  return (
    <Badge tone={SOURCE_TONE[code] ?? "slate"} dot>
      {name}
    </Badge>
  );
}

export function Pagination({
  page,
  pages,
  href,
  className = "border-t border-line",
}: {
  page: number;
  pages: number;
  href: (page: number) => string;
  className?: string;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Phân trang" className={`flex items-center justify-between gap-3 px-5 py-3 text-sm ${className}`}>
      {page > 1 ? (
        <Link href={href(page - 1)} className={button.secondary}>
          Trang trước
        </Link>
      ) : (
        <span />
      )}
      <span className="text-muted">
        Trang {page} / {pages}
      </span>
      {page < pages ? (
        <Link href={href(page + 1)} className={button.secondary}>
          Trang sau
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
