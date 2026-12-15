export interface NavItem {
  href: string;
  label: string;
}

export const primaryNav: NavItem[] = [
  { href: "/", label: "الرئيسية" },
  { href: "/movies", label: "أفلام" },
  { href: "/series", label: "مسلسلات" },
  { href: "/rooms", label: "غرف" },
  { href: "/search", label: "بحث" },
  { href: "/my-list", label: "قائمتي" },
];

export const mobileNav: NavItem[] = [...primaryNav];

export const footerExplore: NavItem[] = [
  { href: "/movies", label: "أفلام" },
  { href: "/series", label: "مسلسلات" },
  { href: "/browse?type=movie&category=%D8%A7%D9%81%D9%84%D8%A7%D9%85+%D8%A7%D9%86%D9%85%D9%8A", label: "أنمي" },
  { href: "/browse?type=series&category=%D9%85%D8%B3%D9%84%D8%B3%D9%84%D8%A7%D8%AA+%D8%B1%D9%85%D8%B6%D8%A7%D9%86+2026", label: "رمضان 2026" },
  { href: "/my-list", label: "قائمتي" },
];

export const TELEGRAM_URL = "https://t.me/B_Q_5";
export const TELEGRAM_USERNAME = "@B_Q_5";
export const INSTAGRAM_URL = "https://www.instagram.com/qgq.t/";
export const INSTAGRAM_USERNAME = "@qgq.t";
