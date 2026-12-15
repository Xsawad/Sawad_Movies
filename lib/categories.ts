import type { Category } from "./types";

/* Verified live category labels (hackers-iq /api/categories), rendered in English
   for interface consistency; unknown backend labels render as returned. */
const CATEGORY_NAMES_EN: Record<string, string> = {
  "افلام اجنبي": "Foreign Films",
  "افلام اسيوية": "Asian Films",
  "افلام انمي": "Anime Films",
  "افلام تركية": "Turkish Films",
  "افلام عربي": "Arabic Films",
  "افلام هندي": "Indian Films",
  "برامج تلفزيونية": "TV Programs",
  "رمضان 2022": "Ramadan 2022",
  "عروض مصارعة": "Wrestling Shows",
  "مسرحيات عربية": "Arabic Stage Plays",
  "مسلسلات اجنبي": "International Series",
  "مسلسلات اسيوية": "Asian Series",
  "مسلسلات انمي": "Anime Series",
  "مسلسلات تركية": "Turkish Series",
  "مسلسلات رمضان 2023": "Ramadan Series 2023",
  "مسلسلات رمضان 2024": "Ramadan Series 2024",
  "مسلسلات رمضان 2025": "Ramadan Series 2025",
  "مسلسلات رمضان 2026": "Ramadan Series 2026",
  "مسلسلات عربي": "Arabic Series",
  "مسلسلات مدبلجة": "Dubbed Series",
  "مسلسلات هندية": "Indian Series",
};

export function categoryDisplayName(category: Category): string {
  return CATEGORY_NAMES_EN[category.name] ?? category.name;
}
