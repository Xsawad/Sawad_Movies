/* تنظيف أسماء العناوين من الكلمات الزائدة:
   - بادئات مثل: فيلم / فليم / فيليم / فلم
   - لواحق مثل: مترجم / مترجم اون لاين / مترجم أونلاين / أون لاين
   يُستخدم في كل مكان تُعرض فيه أسماء الأعمال. */

const LEAD_TOKENS = ["فيلم", "فليم", "فيليم", "فلم", "فِلم", "فِليم"];

const TRAIL_PHRASES = [
  "مترجم اون لاين",
  "مترجم أون لاين",
  "مترجم اونلاين",
  "مترجم أونلاين",
  "مترجمه اون لاين",
  "مترجمه اونلاين",
  "مترجم",
  "مترجمه",
  "اون لاين",
  "أون لاين",
  "اونلاين",
  "أونلاين",
  "online",
];

const EDGE_PUNCT = /^[\s\-–—|·:،,.!?]+|[\s\-–—|·:،,.!?]+$/g;

function normalizeWhitespace(value: string): string {
  return value.replace(/\u0640+/g, "").replace(/\s+/g, " ").trim();
}

function stripLeading(raw: string): string {
  let out = raw;
  for (let guard = 0; guard < 4; guard += 1) {
    const match = out.match(/^(\S+)\s*(.*)$/);
    if (!match) break;
    const token = match[1].replace(/[:\-–—|.,،]+$/g, "");
    if (!LEAD_TOKENS.includes(token)) break;
    out = match[2];
  }
  return out.trim();
}

function stripTrailing(raw: string): string {
  let out = raw;
  for (let guard = 0; guard < 6; guard += 1) {
    const trimmed = out.replace(EDGE_PUNCT, "").trim();
    if (!trimmed) return "";
    let changed = false;
    for (const phrase of TRAIL_PHRASES) {
      if (trimmed.length <= phrase.length) continue;
      const tail = trimmed.slice(trimmed.length - phrase.length);
      if (tail.toLowerCase() !== phrase.toLowerCase()) continue;
      const before = trimmed.slice(0, trimmed.length - phrase.length);
      // يجب أن تكون الكلمة كاملة (مسافة أو فاصل قبلها)
      if (before && !/[\s\-–—|·:،,.]$/.test(before)) continue;
      out = before;
      changed = true;
      break;
    }
    if (!changed) { out = trimmed; break; }
  }
  return out.replace(EDGE_PUNCT, "").trim();
}

/** يعيد الاسم النظيف، أو الاسم الأصلي إن أصبح فارغاً. */
export function cleanTitle(raw: string | null | undefined, fallback = ""): string {
  const original = normalizeWhitespace(raw ?? "");
  if (!original) return fallback;
  const cleaned = stripTrailing(stripLeading(original));
  const result = cleaned.replace(EDGE_PUNCT, "").trim();
  return result.length >= 2 ? result : original;
}

/** نسخة آمنة للاستخدام في مفاتيح/روابط لا تتغيّر. */
export const cleanTitleSafe = cleanTitle;
