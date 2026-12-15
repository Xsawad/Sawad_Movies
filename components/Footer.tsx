import Link from "next/link";
import { CinemaLogo } from "./CinemaLogo";
import { Copyright } from "./Copyright";
import { TelegramIcon } from "./TelegramIcon";
import { Instagram } from "lucide-react";
import { footerExplore, TELEGRAM_URL, TELEGRAM_USERNAME, INSTAGRAM_URL, INSTAGRAM_USERNAME } from "./navigation";

export function Footer() {
  return (
    <footer className="mt-10 border-t border-line/70 bg-ink-soft/60" aria-label="التذييل">
      <div className="rail py-12">
        <div className="grid gap-10 md:grid-cols-[1.5fr_1fr_1fr]">
          <div className="max-w-sm">
            <Link href="/" aria-label="Sawad Movies">
              <CinemaLogo />
            </Link>
            <p className="mt-4 text-sm leading-relaxed text-fg-muted">
              Sawad Movies — منصّتك لاكتشاف الأفلام والمسلسلات والأنمي ومتابعة أحدث الإضافات بتجربة مشاهدة أنيقة على الهاتف والحاسوب.
            </p>
          </div>

          <nav aria-label="استكشف">
            <h2 className="text-sm font-bold text-white">استكشف</h2>
            <ul className="mt-4 space-y-2.5">
              {footerExplore.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="text-sm text-fg-muted transition-colors hover:text-white">{item.label}</Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="المساعدة">
            <h2 className="text-sm font-bold text-white">المساعدة</h2>
            <ul className="mt-4 space-y-2.5">
              <li><Link href="/support" className="text-sm text-fg-muted transition-colors hover:text-white">الأسئلة الشائعة</Link></li>
              <li><Link href="/browse" className="text-sm text-fg-muted transition-colors hover:text-white">كل المحتوى</Link></li>
              <li><Link href="/my-list" className="text-sm text-fg-muted transition-colors hover:text-white">قائمتي</Link></li>
            </ul>
          </nav>
        </div>

        <div className="mt-10 grid gap-3 border-t border-line/60 pt-6 text-center sm:grid-cols-3 sm:items-center sm:gap-4">
          <div className="sm:justify-self-end"><Copyright /></div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" aria-label={`Instagram ${INSTAGRAM_USERNAME}`} className="inline-flex items-center gap-2 text-xs text-fg-muted transition-colors hover:text-white" dir="ltr">
              <Instagram className="h-4 w-4" aria-hidden="true" /> <span>{INSTAGRAM_USERNAME}</span>
            </a>
            <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer" aria-label={`Telegram ${TELEGRAM_USERNAME}`} className="inline-flex items-center gap-2 text-xs text-fg-muted transition-colors hover:text-white" dir="ltr">
              <TelegramIcon className="h-4 w-4" /> <span>{TELEGRAM_USERNAME}</span>
            </a>
          </div>
          <p className="text-xs text-fg-muted sm:justify-self-start">تطوير وبرمجة <span className="font-bold text-white">Hasan Ali</span> <span className="text-brand">· sawad</span></p>
        </div>
      </div>
    </footer>
  );
}
