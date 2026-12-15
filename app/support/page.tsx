import type { Metadata } from "next";
import { TelegramIcon } from "@/components/TelegramIcon";
import { TELEGRAM_URL, TELEGRAM_USERNAME } from "@/components/navigation";

export const metadata: Metadata = { title: "المساعدة والأسئلة الشائعة", description: "أسئلة شائعة عن المشاهدة والجودة والترجمة في Sawad Movies." };

const FAQ = [
  { q: "هل المشاهدة مجانية؟", a: "المحتوى المتاح على Sawad Movies مجاني للمشاهدة. بعض المصادر قد تكون غير متاحة مؤقتاً حسب مزوّدها." },
  { q: "كيف أغيّر جودة الفيديو؟", a: "أثناء التشغيل، اضغط زر الإعدادات (الترس) أسفل المشغّل ثم اختر الجودة المناسبة: 1080p أو 720p أو 480p أو اتركها على «تلقائي» لتتغيّر مع سرعة اتصالك." },
  { q: "كيف أفعّل الترجمة؟", a: "اضغط زر الترجمة (CC) في المشغّل واختر اللغة، أو «إيقاف» لإخفائها. تظهر الخيارات فقط إذا كان المصدر يحتوي على ترجمة." },
  { q: "لماذا لا يعمل الفيديو؟", a: "قد يكون المصدر الخارجي متوقفاً مؤقتاً. جرّب إعادة التحميل أو افتح العنوان لاحقاً، أو راسلنا على تيليغرام وسنحدّث المصدر." },
  { q: "هل تُحفظ قائمتي ومتابعتي؟", a: "نعم، «قائمتي» و«متابعة المشاهدة» تُحفظ محلياً على جهازك في المتصفح ولا تحتاج إلى حساب." },
  { q: "هل يعمل على الجوال؟", a: "نعم، الموقع مصمّم بالكامل للجوال والتابلت والحاسوب، ويدعم ملء الشاشة والصورة داخل الصورة." },
];

export default function Page() {
  return (
    <div className="rail max-w-4xl pb-20 pt-28">
      <p className="eyebrow mb-3 text-brand">الدعم</p>
      <h1 className="display text-3xl font-black text-white sm:text-4xl">كيف يمكننا مساعدتك؟</h1>
      <p className="mt-3 text-sm text-fg-dim">أجوبة سريعة لأكثر الأسئلة شيوعاً. إن لم تجد إجابتك، راسلنا مباشرة.</p>

      <div className="mt-8 divide-y divide-line rounded-2xl border border-line bg-surface/50">
        {FAQ.map((item) => (
          <details key={item.q} className="group px-5 py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-bold text-white sm:text-base">
              {item.q}
              <span className="text-fg-muted transition-transform group-open:rotate-45" aria-hidden="true">+</span>
            </summary>
            <p className="mt-2 text-sm leading-relaxed text-fg-dim">{item.a}</p>
          </details>
        ))}
      </div>

      <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className="mt-8 inline-flex items-center gap-2.5 rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-white transition-colors hover:border-white/30">
        <TelegramIcon className="h-4.5 w-4.5" />
        تواصل معنا على تيليغرام
        <span className="text-fg-muted">{TELEGRAM_USERNAME}</span>
      </a>
    </div>
  );
}
