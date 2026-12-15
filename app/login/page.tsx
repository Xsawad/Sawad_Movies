"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LogIn, UserPlus } from "lucide-react";
import { useSession } from "@/components/auth/SessionProvider";
import { Spinner } from "@/components/Spinner";

export default function LoginPage() {
  const { user, loading, openAuth } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"login" | "register">("login");

  useEffect(() => {
    const wanted = params.get("mode") === "register" ? "register" : "login";
    setMode(wanted);
    openAuth(wanted, wanted === "register" ? "أنشئ حسابك بالبريد واسم المستخدم وكلمة مرور مرتين" : "سجّل الدخول لمتابعة قائمتك وتقييماتك");
  }, [params, openAuth]);

  useEffect(() => {
    if (!loading && user) router.replace("/profile");
  }, [loading, user, router]);

  return (
    <div className="rail flex min-h-[70vh] flex-col items-center justify-center gap-4 pt-28 text-center">
      {loading ? <Spinner size={40} /> : null}
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-line bg-surface/70">
        <LogIn className="h-7 w-7 text-brand" aria-hidden="true" />
      </span>
      <h1 className="display text-3xl font-black text-white">{mode === "register" ? "إنشاء حساب" : "تسجيل الدخول"}</h1>
      <p className="max-w-sm text-sm leading-relaxed text-fg-muted">
        {mode === "register"
          ? "البريد الإلكتروني واسم المستخدم والاسم وكلمة المرور مرتين — كل شيء محفوظ محلياً على هذا الجهاز."
          : "افتح نافذة الدخول أو ارجع للرئيسية. حسابك يجمع قائمتك وتقييماتك وغرفك."}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => openAuth("login")} className="btn btn-white btn-sm">
          <LogIn className="h-4 w-4" aria-hidden="true" /> دخول
        </button>
        <button type="button" onClick={() => openAuth("register")} className="btn btn-red btn-sm">
          <UserPlus className="h-4 w-4" aria-hidden="true" /> حساب جديد
        </button>
        <Link href="/" className="btn btn-outline btn-sm">الرئيسية</Link>
      </div>
    </div>
  );
}
