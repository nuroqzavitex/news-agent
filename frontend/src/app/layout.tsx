import type { Metadata } from "next";
import { Be_Vietnam_Pro, Newsreader } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";

import { AgentStatus, AgentStatusFallback } from "@/components/agent-status";
import { MainNav } from "@/components/main-nav";

import "./globals.css";

const beVietnam = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["vietnamese", "latin"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  title: { default: "News Agent", template: "%s | News Agent" },
  description: "Bảng vận hành của News Agent: tin tức tiếng Việt cho mạng multi-agent MI4304",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${beVietnam.variable} ${newsreader.variable} antialiased`}>
      <body className="min-h-dvh lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:bg-[linear-gradient(to_right,var(--color-sidebar)_16rem,transparent_16rem)]">
        <aside className="flex flex-col bg-sidebar text-white lg:sticky lg:top-0 lg:h-dvh">
          <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-4 lg:pb-6">
            <Link href="/" className="flex items-center gap-3">
              <Logo />
              <span className="leading-tight">
                <span className="block font-serif text-xl font-semibold tracking-tight">News Agent</span>
                <span className="block text-xs text-sidebar-muted">Tin tức cho mạng agent</span>
              </span>
            </Link>
          </div>
          <Suspense fallback={<div className="h-10 lg:h-72" />}>
            <MainNav />
          </Suspense>
          <div className="hidden border-t border-sidebar-line p-4 lg:mt-auto lg:block">
            <Suspense fallback={<AgentStatusFallback />}>
              <AgentStatus />
            </Suspense>
          </div>
        </aside>
        <main className="mx-auto w-full max-w-6xl px-5 py-8 lg:px-10 lg:py-10">{children}</main>
      </body>
    </html>
  );
}

/** A folded newspaper with a signal mark: news, sent between agents. */
function Logo() {
  return (
    <span aria-hidden className="grid size-10 place-items-center rounded-xl bg-action shadow-[0_6px_16px_-6px_rgba(47,84,235,0.9)]">
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 5h11v14H6a2 2 0 0 1-2-2V5Z" />
        <path d="M15 9h3a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-3" />
        <path d="M7.5 9h4M7.5 12.5h4M7.5 16h2.5" />
      </svg>
    </span>
  );
}
