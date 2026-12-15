"use client";

import { useEffect, useState } from "react";
import { AtSign, Lock, Mail, ShieldCheck, User, X } from "lucide-react";
import { Spinner } from "@/components/Spinner";

interface Props {
  open: boolean;
  mode: "login" | "register";
  reason?: string;
  onModeChange: (mode: "login" | "register") => void;
  onClose: () => void;
  onLogin: (login: string, password: string) => Promise<void>;
  onRegister: (payload: { email: string; username: string; displayName: string; password: string; confirm: string }) => Promise<void>;
}

export function AuthModal({ open, mode, reason, onModeChange, onClose, onLogin, onRegister }: Props) {
  const [login, setLogin] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setPassword("");
      setConfirm("");
      setError(null);
    }
  }, [open]);

  useEffect(() => {
    if (mode === "login") setConfirm("");
  }, [mode]);

  if (!open) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "register") {
        if (password !== confirm) throw new Error("كلمتا المرور غير متطابقتين.");
        await onRegister({ email, username, displayName: displayName || username, password, confirm });
      } else {
        await onLogin(login, password);
      }
      setLogin("");
      setPassword("");
      setConfirm("");
      setEmail("");
      setUsername("");
      setDisplayName("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذّر إكمال الطلب.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-black/80 px-4 py-8 backdrop-blur-md sm:items-center" role="dialog" aria-modal="true">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-ink shadow-[0_40px_120px_-30px_rgba(0,0,0,1)] modal-in">
        <div className="relative overflow-hidden bg-gradient-to-bl from-brand/30 via-ink to-ink px-6 pb-5 pt-6">
          <div className="pointer-events-none absolute -end-16 -top-16 h-40 w-40 rounded-full bg-brand/25 blur-3xl" aria-hidden="true" />
          <button type="button" onClick={onClose} className="icon-btn absolute end-3 top-3" aria-label="إغلاق">
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/30 px-3 py-1 text-[0.65rem] font-bold text-white/80">
            <ShieldCheck className="h-3.5 w-3.5 text-brand" aria-hidden="true" /> حساب محلي مشفّر
          </span>
          <h2 className="mt-3 text-2xl font-black text-white">{mode === "login" ? "تسجيل الدخول" : "إنشاء حساب جديد"}</h2>
          <p className="mt-1 text-xs leading-relaxed text-fg-muted">
            {reason ?? "حسابك يحفظ تقييماتك وقائمتك وإنجازاتك وغرفك — التخزين على جهازك في قاعدة بيانات محلية."}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-3 px-6 pb-6 pt-4">
          {mode === "login" ? (
            <Field icon={User} label="اسم المستخدم أو البريد">
              <input value={login} onChange={(e) => setLogin(e.target.value)} required autoComplete="username" dir="ltr" placeholder="username أو email" className="input !pe-10" />
            </Field>
          ) : (
            <>
              <Field icon={Mail} label="البريد الإلكتروني">
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" dir="ltr" placeholder="you@example.com" className="input !pe-10" />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field icon={AtSign} label="اسم المستخدم">
                  <input value={username} onChange={(e) => setUsername(e.target.value)} required autoComplete="username" dir="ltr" placeholder="username" className="input !pe-10" />
                </Field>
                <Field icon={User} label="الاسم المعروض">
                  <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="اسمك" className="input !pe-10" />
                </Field>
              </div>
            </>
          )}

          <Field icon={Lock} label="كلمة المرور">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              placeholder="••••••••"
              className="input !pe-10"
              dir="ltr"
            />
          </Field>

          {mode === "register" ? (
            <Field icon={ShieldCheck} label="تأكيد كلمة المرور">
              <input
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                minLength={6}
                autoComplete="new-password"
                placeholder="••••••••"
                className="input !pe-10"
                dir="ltr"
              />
            </Field>
          ) : null}

          {password && confirm && mode === "register" ? (
            <p className={`text-[0.68rem] font-bold ${password === confirm ? "text-emerald-300" : "text-brand"}`}>
              {password === confirm ? "كلمتا المرور متطابقتان" : "كلمتا المرور مختلفتان"}
            </p>
          ) : null}

          {error ? <p className="rounded-lg border border-brand/40 bg-brand/10 px-3 py-2 text-xs font-semibold text-white">{error}</p> : null}

          <button type="submit" disabled={busy} className="btn btn-white w-full">
            {busy ? <Spinner size={18} light /> : mode === "login" ? "دخول" : "إنشاء الحساب"}
          </button>

          <p className="pt-1 text-center text-xs text-fg-muted">
            {mode === "login" ? "ما عندك حساب؟" : "عندك حساب بالفعل؟"}{" "}
            <button type="button" onClick={() => onModeChange(mode === "login" ? "register" : "login")} className="font-bold text-brand hover:underline">
              {mode === "login" ? "أنشئ واحد" : "سجّل الدخول"}
            </button>
          </p>
        </form>
      </div>
    </div>
  );
}

function Field({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[0.7rem] font-bold text-fg-dim">{label}</span>
      <span className="relative block">
        <Icon className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
        {children}
      </span>
    </label>
  );
}
