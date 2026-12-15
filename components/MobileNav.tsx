"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Film, Tv, Search, Bookmark, Popcorn, Wifi } from "lucide-react";
import { cn } from "@/lib/utils";

const items = [
  { href: "/", label: "الرئيسية", icon: Home },
  { href: "/movies", label: "أفلام", icon: Film },
  { href: "/series", label: "مسلسلات", icon: Tv },
  { href: "/search", label: "بحث", icon: Search },
  { href: "/rooms", label: "غرف", icon: Popcorn },
  { href: "/my-list", label: "قائمتي", icon: Bookmark },
  { href: "/connect", label: "اتصال", icon: Wifi },
];

export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line/80 bg-ink/95 backdrop-blur-xl md:hidden" aria-label="تنقل الجوال">
      <ul className="grid grid-cols-7">
        {items.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn("flex flex-col items-center gap-1 py-2.5 text-[0.66rem] font-semibold transition-colors", active ? "text-brand" : "text-fg-muted")}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="h-[env(safe-area-inset-bottom)]" />
    </nav>
  );
}
