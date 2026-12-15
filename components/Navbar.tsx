"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Bookmark, LogIn, UserRound } from "lucide-react";
import { CinemaLogo } from "./CinemaLogo";
import { MobileMenu } from "./MobileMenu";
import { primaryNav } from "./navigation";
import { cn } from "@/lib/utils";
import { subscribeMyList, getMyList } from "@/lib/mylist";
import { useSession } from "./auth/SessionProvider";
import { Avatar } from "./Avatar";

export function Navbar() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [listCount, setListCount] = useState(0);
  const { user, loading } = useSession();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const sync = () => setListCount(getMyList().length);
    sync();
    return subscribeMyList(sync);
  }, []);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-all duration-300",
        scrolled
          ? "border-b border-line/70 bg-ink/95 backdrop-blur-xl shadow-[0_10px_40px_-20px_rgba(0,0,0,0.9)]"
          : "bg-gradient-to-b from-black/85 via-black/45 to-transparent",
      )}
    >
      <div className="rail flex h-[68px] items-center gap-5">
        <Link href="/" className="shrink-0" aria-label="Sawad Movies — الرئيسية">
          <CinemaLogo />
        </Link>

        <nav aria-label="القائمة الرئيسية" className="hidden items-center gap-0.5 lg:flex">
          {primaryNav.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-lg px-3 py-2 text-[0.92rem] font-semibold transition-colors",
                  active ? "text-white" : "text-fg-dim hover:text-white",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ms-auto flex items-center gap-1">
          <Link
            href="/my-list"
            className="relative hidden items-center gap-2 rounded-lg px-2.5 py-2 text-[0.9rem] font-semibold text-fg-dim transition-colors hover:text-white sm:inline-flex"
            aria-label="قائمتي"
          >
            <Bookmark className="h-5 w-5" aria-hidden="true" />
            <span className="hidden xl:inline">قائمتي</span>
            {listCount > 0 ? (
              <span className="absolute -top-0.5 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[0.62rem] font-bold text-white">
                {listCount}
              </span>
            ) : null}
          </Link>

          {loading ? null : user ? (
            <Link href="/profile" aria-label="ملفي الشخصي" className="hidden shrink-0 sm:flex">
              <Avatar user={user} size="sm" />
            </Link>
          ) : (
            <Link
              href="/login"
              className="hidden items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-white/10 sm:inline-flex"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" /> دخول
            </Link>
          )}

          {!user ? (
            <button type="button" className="hidden items-center gap-1.5 rounded-lg bg-brand px-2.5 py-1.5 text-xs font-bold text-white lg:inline-flex" onClick={() => { window.location.href = "/login?mode=register"; }}>
              <UserRound className="h-3.5 w-3.5" aria-hidden="true" /> حساب جديد
            </button>
          ) : null}

          <div className="lg:hidden">
            <MobileMenu />
          </div>
        </div>
      </div>
    </header>
  );
}
