"use client";

import { FlaskConical, LayoutDashboard, MessagesSquare, Network, Newspaper, ScrollText } from "lucide-react";
import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";

const LINKS = [
  { href: "/", segment: null, label: "Tổng quan", icon: LayoutDashboard },
  { href: "/news", segment: "news", label: "Tin tức", icon: Newspaper },
  { href: "/ask", segment: "ask", label: "Hỏi agent", icon: MessagesSquare },
  { href: "/network", segment: "network", label: "Mạng agent", icon: Network },
  { href: "/messages", segment: "messages", label: "Nhật ký", icon: ScrollText, also: "traces" },
  { href: "/faults", segment: "faults", label: "Fault lab", icon: FlaskConical, also: "login" },
] as const;

export function MainNav() {
  const active = useSelectedLayoutSegment();
  return (
    <nav aria-label="Trang chính" className="overflow-x-auto px-3 pb-3 [scrollbar-width:none] lg:overflow-visible lg:pb-0">
      <ul className="flex gap-1 lg:flex-col">
        {LINKS.map((link) => {
          const current = active === link.segment || ("also" in link && active === link.also);
          const Icon = link.icon;
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={current ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors ${
                  current ? "bg-white/10 text-white" : "text-sidebar-muted hover:bg-white/5 hover:text-white"
                }`}
              >
                <Icon aria-hidden className={`size-[18px] ${current ? "text-[#8fa8ff]" : ""}`} />
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
