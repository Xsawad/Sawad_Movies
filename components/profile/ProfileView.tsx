"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Check,
  Clock,
  Flame,
  Image as ImageIcon,
  KeyRound,
  LayoutGrid,
  Lock,
  LogOut,
  Mail,
  Palette,
  Save,
  Settings,
  Sparkles,
  Star,
  Target,
  Trophy,
  Upload,
  UserRound,
  Users,
} from "lucide-react";
import { useSession } from "@/components/auth/SessionProvider";
import { api, arNumber, type Progress, type SocialUser } from "@/lib/social";
import { FRAMES, NAME_COLORS, TIER_NAMES } from "@/lib/achievements";
import { Avatar } from "@/components/Avatar";
import { Spinner } from "@/components/Spinner";
import { thumbUrl } from "@/lib/cinemana";
import { cn } from "@/lib/utils";

const ACCENTS = ["#e11d2e", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ec4899", "#14b8a6", "#eab308"];

async function toDataUrl(file: File, max: number, quality = 0.82): Promise<string> {
  if (file.type === "image/gif") {
    if (file.size > 900_000) throw new Error("حجم الصورة المتحركة كبير — الحد 900 كيلوبايت.");
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("تعذّر قراءة الملف."));
      reader.readAsDataURL(file);
    });
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("المتصفح لا يدعم معالجة الصور.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/webp", quality);
}

const TABS = [
  { key: "overview" as const, label: "نظرة عامة", icon: LayoutGrid },
  { key: "look" as const, label: "التخصيص", icon: Palette },
  { key: "badges" as const, label: "الإنجازات", icon: Trophy },
  { key: "history" as const, label: "السجل", icon: Clock },
  { key: "account" as const, label: "الحساب", icon: KeyRound },
];

export function ProfileView() {
  const { user, loading, refresh, logout, openAuth } = useSession();
  const router = useRouter();

  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("overview");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);

  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState("");
  const [banner, setBanner] = useState("");
  const [accent, setAccent] = useState("#e11d2e");
  const [frame, setFrame] = useState("none");
  const [nameColor, setNameColor] = useState("");

  const [oldPass, setOldPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [email, setEmail] = useState("");
  const [emailPass, setEmailPass] = useState("");

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const avatarInput = useRef<HTMLInputElement | null>(null);
  const bannerInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName);
    setUsername(user.username);
    setBio(user.bio);
    setAvatar(user.avatar);
    setBanner(user.banner);
    setAccent(user.accent);
    setFrame(user.frame || "none");
    setNameColor(user.nameColor || "");
    setEmail(user.email);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    api.progress().then((p) => active && setProgress(p)).catch(() => {});
    api.history().then((rows) => active && setHistory(Array.isArray(rows) ? rows : [])).catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const level = progress?.level.level ?? 1;

  const frameOptions = useMemo(
    () => FRAMES.map((f) => ({ ...f, locked: f.level > level })),
    [level],
  );

  const missions = useMemo(() => {
    const m = progress?.metrics ?? {};
    return [
      { title: "شاهد عملاً واحداً", value: Number(m.watches ?? 0), target: 1, unit: "عمل" },
      { title: "قيّم عملين بالنجوم", value: Number(m.ratings ?? 0), target: 2, unit: "تقييم" },
      { title: "أضف ثلاثة أعمال لقائمتك", value: Number(m.lists ?? 0), target: 3, unit: "عنوان" },
      { title: "أرسل رسالة في غرفة", value: Number(m.messages ?? 0), target: 1, unit: "رسالة" },
      { title: "أنشئ غرفة مشاهدة", value: Number(m.rooms ?? 0), target: 1, unit: "غرفة" },
    ];
  }, [progress]);

  const save = useCallback(async () => {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      await api.profile({ displayName, username, bio, avatar, banner, accent, frame, nameColor });
      await refresh();
      setMsg("تم حفظ الملف الشخصي");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "تعذّر الحفظ");
    } finally {
      setBusy(false);
    }
  }, [displayName, username, bio, avatar, banner, accent, frame, nameColor, refresh]);

  const changePassword = async () => {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      if (newPass !== confirmPass) throw new Error("كلمتا المرور الجديدتان مختلفتان.");
      await api.password(oldPass, newPass, confirmPass);
      setOldPass("");
      setNewPass("");
      setConfirmPass("");
      setMsg("تم تحديث كلمة المرور");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "تعذّر التغيير");
    } finally {
      setBusy(false);
    }
  };

  const changeEmail = async () => {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      await api.account(email, emailPass);
      setEmailPass("");
      await refresh();
      setMsg("تم تحديث البريد الإلكتروني");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "تعذّر التحديث");
    } finally {
      setBusy(false);
    }
  };

  const pickAvatar = async (file?: File | null) => {
    if (!file) return;
    setErr(null);
    try {
      setAvatar(await toDataUrl(file, 320, 0.86));
    } catch (error) {
      setErr(error instanceof Error ? error.message : "تعذّر رفع الصورة");
    }
  };

  const pickBanner = async (file?: File | null) => {
    if (!file) return;
    setErr(null);
    try {
      setBanner(await toDataUrl(file, 900, 0.72));
    } catch (error) {
      setErr(error instanceof Error ? error.message : "تعذّر رفع الغلاف");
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
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-brand/15">
            <UserRound className="h-8 w-8 text-brand" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-2xl font-black text-white">سجّل الدخول</h1>
          <p className="mt-2 text-sm text-fg-muted">حسابك يحفظ صورتك وغلافك وإنجازاتك وتقييماتك وغرفك — كل شيء محلي.</p>
          <button type="button" onClick={() => openAuth("login", "سجّل الدخول لإدارة ملفك")} className="btn btn-white mt-5 w-full">
            تسجيل الدخول / إنشاء حساب
          </button>
        </div>
      </div>
    );
  }

  const preview: SocialUser = { ...user, displayName, username, avatar, accent, frame, nameColor, bio, banner };
  const metrics = progress?.metrics ?? {};

  return (
    <div className="rail pb-24 pt-[86px]">
      {/* الغلاف */}
      <div className="relative overflow-hidden rounded-3xl border border-line">
        <div
          className={cn("relative h-40 w-full sm:h-56", !banner && "ct-banner-anim")}
          style={
            banner
              ? { backgroundImage: `url(${banner})`, backgroundSize: "cover", backgroundPosition: "center" }
              : { background: `radial-gradient(120% 120% at 100% 0%, ${accent}55, transparent 60%), linear-gradient(120deg,#141018,#0a0b0f)` }
          }
        >
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/25 to-transparent" />
          {level >= 6 ? <div className="ct-banner-rays" aria-hidden="true" /> : null}
        </div>
        <div className="relative -mt-12 flex flex-wrap items-end gap-4 px-4 pb-4 sm:px-6">
          <div className="relative">
            <Avatar user={preview} size="xl" />
            <button
              type="button"
              onClick={() => avatarInput.current?.click()}
              className="absolute -bottom-1 -end-1 flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-ink text-white shadow-lg"
              aria-label="تغيير الصورة"
            >
              <ImageIcon className="h-4 w-4" aria-hidden="true" />
            </button>
            <input ref={avatarInput} type="file" accept="image/*" className="hidden" onChange={(e) => pickAvatar(e.target.files?.[0])} />
          </div>
          <div className="min-w-0 flex-1 pb-1">
            <h1 className="truncate text-2xl font-black text-white sm:text-3xl" style={nameColor ? { color: nameColor, textShadow: `0 0 20px ${nameColor}55` } : undefined}>
              {displayName || "بلا اسم"}
            </h1>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
              <span dir="ltr">@{username}</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 font-bold text-gold">
                <Trophy className="h-3 w-3" aria-hidden="true" /> المستوى {level}
              </span>
              <span className="inline-flex items-center gap-1 text-fg-dim">
                <BadgeCheck className="h-3 w-3 text-brand" aria-hidden="true" /> {TIER_NAMES[Math.min(Math.floor(level / 6), 4)]}
              </span>
            </p>
          </div>
          <div className="flex gap-2 pb-1">
            <Link href="/settings" className="btn btn-outline btn-sm">
              <Settings className="h-3.5 w-3.5" aria-hidden="true" /> الإعدادات
            </Link>
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push("/");
              }}
              className="btn btn-outline btn-sm !text-brand"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" /> خروج
            </button>
          </div>
        </div>

        {/* شريط الخبرة */}
        <div className="px-4 pb-4 sm:px-6">
          <div className="flex items-center justify-between text-[0.65rem] font-bold text-fg-muted">
            <span>خبرة {arNumber(progress?.xp ?? 0)}</span>
            <span>
              {progress?.level.current ?? 0} / {progress?.level.next ?? 100}
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-gradient-to-r from-brand to-gold transition-all duration-700" style={{ width: `${progress?.level.percent ?? 0}%` }} />
          </div>
        </div>
      </div>

      {/* التبويبات */}
      <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {TABS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[0.72rem] font-bold transition-colors",
                tab === item.key ? "border-brand/60 bg-brand/15 text-white" : "border-line bg-white/[0.02] text-fg-muted hover:text-white",
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {item.label}
            </button>
          );
        })}
      </div>

      {msg ? <p className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-200"><Check className="h-4 w-4" aria-hidden="true" />{msg}</p> : null}
      {err ? <p className="mt-3 rounded-xl border border-brand/40 bg-brand/10 px-4 py-2.5 text-xs font-bold text-white">{err}</p> : null}

      {/* نظرة عامة */}
      {tab === "overview" ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-[1.15fr_1fr]">
          <div className="space-y-4">
            <div className="rounded-3xl border border-line bg-surface/60 p-4 sm:p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-black text-white"><Star className="h-4 w-4 text-gold" aria-hidden="true" /> أرقامك</h3>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {[
                  { label: "مشاهدات", value: metrics.watches, icon: Sparkles },
                  { label: "تقييمات", value: metrics.ratings, icon: Star },
                  { label: "إعجابات", value: metrics.likes, icon: Flame },
                  { label: "غرف", value: metrics.rooms, icon: Users },
                  { label: "قائمتي", value: metrics.lists, icon: LayoutGrid },
                  { label: "رسائل", value: metrics.messages, icon: Target },
                  { label: "أيام", value: metrics.days, icon: Clock },
                  { label: "إنجازات", value: progress?.achievements.filter((a) => a.tier > 0).length ?? 0, icon: Trophy },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="rounded-2xl border border-line/70 bg-white/[0.02] p-2.5 text-center">
                      <Icon className="mx-auto h-3.5 w-3.5 text-brand" aria-hidden="true" />
                      <p className="mt-1 text-base font-black tabular-nums text-white">{arNumber(Number(item.value ?? 0))}</p>
                      <p className="text-[0.58rem] text-fg-muted">{item.label}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-3xl border border-line bg-surface/60 p-4 sm:p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-black text-white"><Target className="h-4 w-4 text-brand" aria-hidden="true" /> مهمات اليوم</h3>
              <div className="space-y-2.5">
                {missions.map((mission) => {
                  const done = mission.value >= mission.target;
                  const pct = Math.min(100, Math.round((mission.value / mission.target) * 100));
                  return (
                    <div key={mission.title}>
                      <div className="flex items-center justify-between text-[0.68rem] font-bold">
                        <span className={done ? "text-emerald-300" : "text-white"}>{mission.title}</span>
                        <span className="text-fg-muted tabular-nums">{Math.min(mission.value, mission.target)}/{mission.target}</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div className={cn("h-full rounded-full", done ? "bg-emerald-400" : "bg-brand")} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-3xl border border-line bg-surface/60 p-4 sm:p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-black text-white"><Trophy className="h-4 w-4 text-gold" aria-hidden="true" /> أعلى إنجاز</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {(progress?.achievements ?? []).slice(0, 4).map((a) => (
                  <div key={a.id} className="rounded-2xl border border-line/70 bg-white/[0.02] p-3">
                    <p className="text-xs font-black text-white">{a.title}</p>
                    <p className="mt-0.5 text-[0.6rem] text-fg-muted">{a.tier > 0 ? `${a.tierName} · ${a.metric} ${a.unit}` : a.desc}</p>
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full" style={{ width: `${a.percent}%`, background: a.color }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-3xl border border-line bg-surface/60 p-4 sm:p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-black text-white"><Trophy className="h-4 w-4 text-brand" aria-hidden="true" /> الإنجازات</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(progress?.achievements ?? []).map((a) => (
                  <div key={a.id} className={cn("rounded-2xl border p-2.5 text-center", a.tier > 0 ? "border-white/20 bg-white/[0.04]" : "border-line/60 bg-white/[0.01] opacity-70")}>
                    <span className="mx-auto flex h-8 w-8 items-center justify-center rounded-xl text-[0.65rem] font-black" style={{ background: `${a.color}22`, color: a.color }}>
                      {a.tier > 0 ? a.index : "—"}
                    </span>
                    <p className="mt-1 text-[0.62rem] font-bold text-white">{a.title}</p>
                    <p className="text-[0.55rem] text-fg-muted">{a.tier > 0 ? a.tierName : "لم يبدأ"}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-line bg-surface/60 p-4 sm:p-5">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-black text-white"><Clock className="h-4 w-4 text-brand" aria-hidden="true" /> آخر مشاهدة</h3>
                <button type="button" onClick={() => setTab("history")} className="text-[0.65rem] font-bold text-brand">الكل</button>
              </div>
              {history.length === 0 ? (
                <p className="py-6 text-center text-xs text-fg-muted">لم تشاهد شيئاً بعد.</p>
              ) : (
                <div className="space-y-2">
                  {history.slice(0, 4).map((row) => (
                    <div key={String(row.media_uid)} className="flex items-center gap-2">
                      <span className="poster h-14 w-10 shrink-0">
                        {row.poster ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={thumbUrl(String(row.poster))} alt={String(row.title)} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.72rem] font-bold text-white">{String(row.title || "بلا عنوان")}</span>
                        <span className="block text-[0.58rem] text-fg-muted">{String(row.kind === "series" ? "مسلسل" : "فيلم")}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* التخصيص */}
      {tab === "look" ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="rounded-3xl border border-line bg-surface/60 p-4 sm:p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-black text-white"><ImageIcon className="h-4 w-4 text-brand" aria-hidden="true" /> الصورة والغلاف</h3>
            <p className="text-[0.68rem] leading-relaxed text-fg-muted">ارفع صورة عادية أو صورة شفافة PNG أو صورة متحركة GIF (حد 900 كيلوبايت).</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => avatarInput.current?.click()} className="btn btn-outline btn-sm">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" /> صورة الملف
              </button>
              <button type="button" onClick={() => bannerInput.current?.click()} className="btn btn-outline btn-sm">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" /> غلاف متحرك
              </button>
              <button type="button" onClick={() => { setAvatar(""); setBanner(""); }} className="btn btn-outline btn-sm">إزالة</button>
            </div>
            <input ref={bannerInput} type="file" accept="image/*" className="hidden" onChange={(e) => pickBanner(e.target.files?.[0])} />

            <div className="mt-4 rounded-2xl border border-line bg-black/40 p-3">
              <p className="mb-2 text-[0.65rem] font-bold text-fg-muted">معاينة الإطار</p>
              <div className="flex items-center gap-3">
                <Avatar user={{ ...preview, displayName, avatar, frame, accent, nameColor }} size="lg" />
                <span className="text-sm font-black" style={nameColor ? { color: nameColor } : { color: "#fff" }}>{displayName || "اسمك"}</span>
              </div>
            </div>

            <p className="mb-2 mt-4 text-xs font-bold text-fg-dim">الإطار (يُفتح بالمستويات)</p>
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
              {frameOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  disabled={option.locked}
                  onClick={() => setFrame(option.id)}
                  className={cn(
                    "relative flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[0.55rem] font-bold",
                    frame === option.id ? "border-brand bg-brand/10 text-white" : "border-line text-fg-muted",
                    option.locked && "opacity-40",
                  )}
                >
                  <span className={cn("flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-white/5", option.id !== "none" && `av-frame-${option.id}`)}>
                    <Avatar user={{ displayName, avatar, accent, frame: "none" }} size="xs" />
                  </span>
                  {option.label}
                  {option.locked ? <Lock className="absolute end-1 top-1 h-2.5 w-2.5" aria-hidden="true" /> : null}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-3xl border border-line bg-surface/60 p-4 sm:p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-black text-white"><Palette className="h-4 w-4 text-brand" aria-hidden="true" /> الألوان</h3>
              <p className="mb-2 text-xs font-bold text-fg-dim">لون الملف</p>
              <div className="flex flex-wrap gap-2">
                {ACCENTS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setAccent(color)}
                    aria-label={color}
                    className={cn("h-8 w-8 rounded-full border-2 transition-transform hover:scale-110", accent === color ? "border-white" : "border-transparent")}
                    style={{ background: color }}
                  />
                ))}
              </div>
              <p className="mb-2 mt-4 text-xs font-bold text-fg-dim">لون الاسم</p>
              <div className="flex flex-wrap gap-2">
                {NAME_COLORS.map((color, i) => (
                  <button
                    key={color || `default-${i}`}
                    type="button"
                    onClick={() => setNameColor(color)}
                    aria-label={color || "افتراضي"}
                    className={cn("flex h-8 w-8 items-center justify-center rounded-full border-2 text-[0.55rem] font-black", nameColor === color ? "border-white" : "border-transparent")}
                    style={{ background: color || "#22252d", color: color ? "#08080a" : "#9aa1ad" }}
                  >
                    {color ? "" : "تلقائي"}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-line bg-surface/60 p-4 sm:p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-black text-white"><UserRound className="h-4 w-4 text-brand" aria-hidden="true" /> البيانات</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[0.7rem] font-bold text-fg-dim">الاسم المعروض</span>
                  <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[0.7rem] font-bold text-fg-dim">اسم المستخدم</span>
                  <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} dir="ltr" maxLength={24} />
                </label>
              </div>
              <label className="mt-3 block">
                <span className="mb-1 block text-[0.7rem] font-bold text-fg-dim">نبذة</span>
                <textarea className="input min-h-20" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={160} />
              </label>
              <button type="button" onClick={save} disabled={busy} className="btn btn-white mt-4">
                {busy ? <Spinner size={18} light /> : <><Save className="h-4 w-4" aria-hidden="true" /> حفظ التغييرات</>}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* الإنجازات */}
      {tab === "badges" ? (
        <div className="mt-4 rounded-3xl border border-line bg-surface/60 p-4 sm:p-6">
          <h3 className="mb-1 flex items-center gap-2 text-base font-black text-white"><Trophy className="h-4 w-4 text-gold" aria-hidden="true" /> كل الإنجازات</h3>
          <p className="mb-4 text-xs text-fg-muted">كل إنجاز فيه خمس درجات: برونزي، فضي، ذهبي، بلاتيني، أسطوري. كل ما تشاهد وتقيّم أكثر تفتح ألقاباً وإطارات جديدة.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {(progress?.achievements ?? []).map((a) => (
              <div key={a.id} className="rounded-2xl border border-line bg-white/[0.02] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-black text-white">{a.title}</p>
                    <p className="text-[0.65rem] text-fg-muted">{a.desc}</p>
                  </div>
                  <span className="rounded-full px-2 py-0.5 text-[0.58rem] font-black" style={{ background: `${a.color}22`, color: a.color }}>{a.tierName}</span>
                </div>
                <div className="mt-2 flex items-center justify-between text-[0.6rem] font-bold text-fg-muted">
                  <span>{a.metric} {a.unit}</span>
                  <span>{a.index >= 5 ? "مكتمل" : `التالي ${a.target}`}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full transition-all" style={{ width: `${a.percent}%`, background: a.color }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* السجل */}
      {tab === "history" ? (
        <div className="mt-4 rounded-3xl border border-line bg-surface/60 p-4 sm:p-6">
          <h3 className="mb-3 flex items-center gap-2 text-base font-black text-white"><Clock className="h-4 w-4 text-brand" aria-hidden="true" /> سجل المشاهدة</h3>
          {history.length === 0 ? (
            <p className="py-10 text-center text-sm text-fg-muted">لا شيء بعد — ابدأ المشاهدة.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {history.map((row) => (
                <div key={String(row.media_uid)} className="overflow-hidden rounded-xl border border-line bg-black/30">
                  <div className="aspect-[2/3]">
                    {row.poster ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbUrl(String(row.poster))} alt={String(row.title)} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                    ) : null}
                  </div>
                  <p className="line-2 px-1.5 py-1 text-[0.6rem] font-bold text-white">{String(row.title || "بلا عنوان")}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* الحساب */}
      {tab === "account" ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="rounded-3xl border border-line bg-surface/60 p-4 sm:p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-black text-white"><Mail className="h-4 w-4 text-brand" aria-hidden="true" /> البريد الإلكتروني</h3>
            <label className="block">
              <span className="mb-1 block text-[0.7rem] font-bold text-fg-dim">البريد</span>
              <input className="input" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="mt-2 block">
              <span className="mb-1 block text-[0.7rem] font-bold text-fg-dim">كلمة المرور الحالية للتأكيد</span>
              <input className="input" type="password" dir="ltr" value={emailPass} onChange={(e) => setEmailPass(e.target.value)} />
            </label>
            <button type="button" onClick={changeEmail} disabled={busy || !email || !emailPass} className="btn btn-white mt-3">تحديث البريد</button>
          </div>

          <div className="rounded-3xl border border-line bg-surface/60 p-4 sm:p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-black text-white"><KeyRound className="h-4 w-4 text-brand" aria-hidden="true" /> كلمة المرور</h3>
            <input className="input" type="password" dir="ltr" placeholder="كلمة المرور الحالية" value={oldPass} onChange={(e) => setOldPass(e.target.value)} />
            <input className="input mt-2" type="password" dir="ltr" placeholder="الجديدة" value={newPass} onChange={(e) => setNewPass(e.target.value)} />
            <input className="input mt-2" type="password" dir="ltr" placeholder="تأكيد الجديدة" value={confirmPass} onChange={(e) => setConfirmPass(e.target.value)} />
            <p className="mt-1 text-[0.6rem] text-fg-muted">{newPass && confirmPass ? (newPass === confirmPass ? "متطابقتان" : "مختلفتان") : ""}</p>
            <button type="button" onClick={changePassword} disabled={busy || !oldPass || newPass.length < 6} className="btn btn-outline mt-3">تحديث كلمة المرور</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
