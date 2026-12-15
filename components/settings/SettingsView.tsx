"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell, Eye, Gauge, Languages, MessageSquare, Palette, Save, ShieldCheck, Subtitles, UserRound } from "lucide-react";
import { useSession } from "@/components/auth/SessionProvider";
import { api } from "@/lib/social";
import { Spinner } from "@/components/Spinner";
import { cn } from "@/lib/utils";

export interface Prefs {
  quality: "auto" | "720" | "1080";
  subLang: "ar" | "en" | "off";
  subSize: number;
  autoplayNext: boolean;
  reduceMotion: boolean;
  rememberPosition: boolean;
  chatSound: boolean;
  chatFont: "sm" | "md" | "lg";
  chatCompact: boolean;
  showActivity: boolean;
  publicProfile: boolean;
  themeAccent: string;
}

const DEFAULTS: Prefs = {
  quality: "auto",
  subLang: "ar",
  subSize: 100,
  autoplayNext: true,
  reduceMotion: false,
  rememberPosition: true,
  chatSound: true,
  chatFont: "md",
  chatCompact: false,
  showActivity: true,
  publicProfile: true,
  themeAccent: "#e50914",
};

export function readPrefs(): Prefs {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = JSON.parse(localStorage.getItem("ct:prefs") ?? "{}") as Partial<Prefs>;
    return { ...DEFAULTS, ...raw };
  } catch {
    return DEFAULTS;
  }
}

export function writePrefs(next: Prefs) {
  try {
    localStorage.setItem("ct:prefs", JSON.stringify(next));
  } catch {
    /* تجاهل */
  }
}

export function SettingsView() {
  const { user, loading, openAuth, refresh } = useSession();
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const local = readPrefs();
    const remote = (user?.prefs ?? {}) as Partial<Prefs>;
    setPrefs({ ...local, ...remote });
  }, [user]);

  const update = <K extends keyof Prefs>(key: K, value: Prefs[K]) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      writePrefs(next);
      return next;
    });
    setSaved(false);
  };

  const save = async () => {
    setBusy(true);
    try {
      writePrefs(prefs);
      if (user) await api.prefs(prefs as unknown as Record<string, unknown>);
      await refresh();
      setSaved(true);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="rail flex min-h-[60vh] items-center justify-center pt-28">
        <Spinner size={40} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="rail pt-28">
        <div className="mx-auto max-w-md rounded-3xl border border-line bg-surface/70 p-8 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-brand" aria-hidden="true" />
          <h1 className="mt-3 text-2xl font-black text-white">الإعدادات</h1>
          <p className="mt-2 text-sm text-fg-muted">سجّل الدخول لحفظ إعداداتك في حسابك.</p>
          <button type="button" onClick={() => openAuth("login", "سجّل الدخول لحفظ إعداداتك")} className="btn btn-white mt-5 w-full">دخول</button>
        </div>
      </div>
    );
  }

  return (
    <div className="rail max-w-3xl pb-24 pt-28">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow mb-1 text-brand">التحكم الكامل</p>
          <h1 className="display text-3xl font-black text-white">الإعدادات</h1>
          <p className="mt-1 text-xs text-fg-muted">تُحفظ في حسابك وعلى هذا الجهاز.</p>
        </div>
        <Link href="/profile" className="btn btn-outline btn-sm"><UserRound className="h-4 w-4" aria-hidden="true" /> الملف الشخصي</Link>
      </header>

      <div className="space-y-4">
        <Section title="المشغّل" icon={Gauge}>
          <Row label="الجودة الافتراضية" hint="تُختار تلقائياً حسب سرعة الاتصال عند auto">
            <div className="flex gap-1">
              {(["auto", "720", "1080"] as const).map((q) => (
                <button key={q} type="button" onClick={() => update("quality", q)} className={chip(prefs.quality === q)}>
                  {q === "auto" ? "تلقائي" : q}
                </button>
              ))}
            </div>
          </Row>
          <Row label="التشغيل التلقائي للحلقة التالية">
            <Toggle value={prefs.autoplayNext} onChange={(v) => update("autoplayNext", v)} />
          </Row>
          <Row label="تذكّر موضع التوقف">
            <Toggle value={prefs.rememberPosition} onChange={(v) => update("rememberPosition", v)} />
          </Row>
          <Row label="تقليل الحركة" hint="يوقف الأنيميشن والانتقالات">
            <Toggle value={prefs.reduceMotion} onChange={(v) => update("reduceMotion", v)} />
          </Row>
        </Section>

        <Section title="الترجمة" icon={Subtitles}>
          <Row label="اللغة الافتراضية" hint="لا تُفرض أبداً — تُفتح فقط عند اختيارك">
            <div className="flex gap-1">
              {([["ar", "عربي"], ["en", "English"], ["off", "إيقاف"]] as const).map(([key, label]) => (
                <button key={key} type="button" onClick={() => update("subLang", key)} className={chip(prefs.subLang === key)}>{label}</button>
              ))}
            </div>
          </Row>
          <Row label="حجم الخط" hint={`${prefs.subSize}%`}>
            <input
              type="range"
              min={70}
              max={170}
              step={5}
              value={prefs.subSize}
              onChange={(e) => update("subSize", Number(e.target.value))}
              className="w-40 accent-[#e50914]"
            />
          </Row>
        </Section>

        <Section title="الدردشة والغرف" icon={MessageSquare}>
          <Row label="حجم خط الدردشة">
            <div className="flex gap-1">
              {([["sm", "صغير"], ["md", "وسط"], ["lg", "كبير"]] as const).map(([key, label]) => (
                <button key={key} type="button" onClick={() => update("chatFont", key)} className={chip(prefs.chatFont === key)}>{label}</button>
              ))}
            </div>
          </Row>
          <Row label="وضع مضغوط">
            <Toggle value={prefs.chatCompact} onChange={(v) => update("chatCompact", v)} />
          </Row>
          <Row label="صوت التنبيه عند رسالة جديدة">
            <Toggle value={prefs.chatSound} onChange={(v) => update("chatSound", v)} />
          </Row>
        </Section>

        <Section title="الخصوصية" icon={Eye}>
          <Row label="إظهار نشاطي في الغرف">
            <Toggle value={prefs.showActivity} onChange={(v) => update("showActivity", v)} />
          </Row>
          <Row label="ملفي متاح للجميع">
            <Toggle value={prefs.publicProfile} onChange={(v) => update("publicProfile", v)} />
          </Row>
          <Row label="الإشعارات داخل الموقع">
            <Toggle value={true} onChange={() => {}} />
          </Row>
        </Section>

        <Section title="المظهر" icon={Palette}>
          <Row label="لون التمييز">
            <div className="flex flex-wrap gap-2">
              {["#e50914", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ec4899", "#14b8a6"].map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => update("themeAccent", color)}
                  aria-label={color}
                  className={cn("h-7 w-7 rounded-full border-2", prefs.themeAccent === color ? "border-white" : "border-transparent")}
                  style={{ background: color }}
                />
              ))}
            </div>
          </Row>
        </Section>

        <div className="flex items-center gap-3">
          <button type="button" onClick={save} disabled={busy} className="btn btn-white">
            {busy ? <Spinner size={18} light /> : <><Save className="h-4 w-4" aria-hidden="true" /> حفظ الإعدادات</>}
          </button>
          {saved ? <span className="text-xs font-bold text-emerald-300">تم الحفظ</span> : null}
          <span className="ms-auto inline-flex items-center gap-1 text-[0.65rem] text-fg-muted">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> التخزين محلي بالكامل
          </span>
        </div>
      </div>
    </div>
  );
}

function Section({ title, icon: Icon, children }: { title: string; icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-surface/60 p-4 sm:p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-white">
        <Icon className="h-4 w-4 text-brand" aria-hidden="true" /> {title}
      </h2>
      <div className="divide-y divide-line/60">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
      <div className="min-w-0">
        <p className="text-[0.78rem] font-bold text-white">{label}</p>
        {hint ? <p className="text-[0.6rem] text-fg-muted">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
      className={cn("relative h-6 w-11 shrink-0 rounded-full border transition-colors", value ? "border-brand bg-brand" : "border-line bg-white/10")}
    >
      <span className={cn("absolute top-0.5 rounded-full bg-white transition-all", value ? "start-0.5" : "start-[1.35rem]")} style={{ height: 18, width: 18 }} />
    </button>
  );
}

const chip = (active: boolean) =>
  cn(
    "rounded-full border px-2.5 py-1 text-[0.65rem] font-bold transition-colors",
    active ? "border-brand/60 bg-brand/15 text-white" : "border-line text-fg-muted hover:text-white",
  );

void Languages;
void Bell;
