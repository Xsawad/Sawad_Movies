"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Bookmark, Film, LogIn, LogOut, Menu, Settings, UserPlus, Users, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { CinemaLogo } from "./CinemaLogo";
import { primaryNav } from "./navigation";
import { cn } from "@/lib/utils";
import { useSession } from "./auth/SessionProvider";
import { Avatar } from "./Avatar";

export function MobileMenu() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { user, openAuth, logout } = useSession();

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button type="button" className="icon-btn lg:hidden" aria-label="فتح القائمة">
          <Menu className="h-6 w-6" aria-hidden="true" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm" />
        <Dialog.Content className="fixed inset-y-0 end-0 z-[61] flex h-[100dvh] w-[min(22rem,calc(100vw-1.25rem))] flex-col border-s border-line bg-ink p-5 shadow-2xl focus:outline-none">
          <Dialog.Title className="sr-only">قائمة التنقل</Dialog.Title>
          <Dialog.Description className="sr-only">روابط الموقع والحساب</Dialog.Description>

          <div className="flex items-center justify-between border-b border-line pb-4">
            <CinemaLogo compact />
            <Dialog.Close asChild>
              <button type="button" className="icon-btn" aria-label="إغلاق القائمة">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {/* الحساب */}
          <div className="mt-4">
            {user ? (
              <div className="rounded-2xl border border-line bg-surface/70 p-3">
                <Link
                  href="/profile"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3"
                >
                  <Avatar user={user} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-black text-white" style={user.nameColor ? { color: user.nameColor } : undefined}>
                      {user.displayName}
                    </span>
                    <span className="block truncate text-[0.68rem] text-fg-muted" dir="ltr">@{user.username}</span>
                  </span>
                </Link>
                <div className="mt-3 grid grid-cols-2 gap-1.5">
                  <Link href="/profile" onClick={() => setOpen(false)} className="btn btn-outline btn-sm justify-center">
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> ملفي
                  </Link>
                  <Link href="/settings" onClick={() => setOpen(false)} className="btn btn-outline btn-sm justify-center">
                    <Settings className="h-3.5 w-3.5" aria-hidden="true" /> الإعدادات
                  </Link>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    setOpen(false);
                  }}
                  className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-line px-3 py-2 text-[0.7rem] font-bold text-fg-muted"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" /> خروج
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-line bg-gradient-to-bl from-brand/15 to-transparent p-3">
                <p className="text-sm font-black text-white">حسابك في Sawad Movies</p>
                <p className="mt-1 text-[0.68rem] leading-relaxed text-fg-muted">
                  سجّل بالبريد واسم المستخدم وكلمة مرور مرتين — حساب واحد يجمع قائمتك وتقييماتك وإنجازاتك وغرفك.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      openAuth("login");
                    }}
                    className="btn btn-white btn-sm justify-center"
                  >
                    <LogIn className="h-3.5 w-3.5" aria-hidden="true" /> دخول
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      openAuth("register");
                    }}
                    className="btn btn-red btn-sm justify-center"
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> حساب جديد
                  </button>
                </div>
              </div>
            )}
          </div>

          <nav aria-label="الجوال" className="mt-4 flex-1 overflow-y-auto">
            <ul className="space-y-1">
              {primaryNav.map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "flex min-h-[2.9rem] items-center rounded-xl px-4 text-[0.95rem] font-semibold transition-colors",
                        active ? "bg-elevated text-white" : "text-fg-dim hover:bg-white/5 hover:text-white",
                      )}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="mt-3 grid grid-cols-3 gap-1.5 border-t border-line pt-3">
            <Link href="/rooms" onClick={() => setOpen(false)} className="flex flex-col items-center gap-1 rounded-xl py-2 text-[0.62rem] font-bold text-fg-dim">
              <Film className="h-4 w-4" aria-hidden="true" /> غرف
            </Link>
            <Link href="/my-list" onClick={() => setOpen(false)} className="flex flex-col items-center gap-1 rounded-xl py-2 text-[0.62rem] font-bold text-fg-dim">
              <Bookmark className="h-4 w-4" aria-hidden="true" /> قائمتي
            </Link>
            <Link href={user ? `/profile` : "/profile"} onClick={() => setOpen(false)} className="flex flex-col items-center gap-1 rounded-xl py-2 text-[0.62rem] font-bold text-fg-dim">
              <Users className="h-4 w-4" aria-hidden="true" /> ملفي
            </Link>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
