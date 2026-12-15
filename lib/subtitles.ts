/* محلّل ترجمات VTT/SRT — متسامح مع الصيغتين ومشفّر العربية. */

export interface Cue {
  start: number;
  end: number;
  text: string;
}

export interface SubStyle {
  bg: number;
  size: number;
  pos: number;
}

export const DEFAULT_SUB_STYLE: SubStyle = { bg: 15, size: 21, pos: 7 };
export const SUB_STYLE_KEY = "cinemator:substyle";

export function toSeconds(value: string): number {
  const parts = value.replace(",", ".").split(":");
  if (parts.length < 3) return 0;
  return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
}

export function parseCues(raw: string): Cue[] {
  if (!raw) return [];
  const text = raw.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");
  const cues: Cue[] = [];
  const re =
    /(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3})[^\n]*\n([\s\S]*?)(?=\n\s*\n|\s*$)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const start = toSeconds(match[1]);
    const end = toSeconds(match[2]);
    const body = match[3]
      .split("\n")
      .map((line) => line.replace(/<[^>]+>/g, "").replace(/\{[^}]+\}/g, "").trim())
      .filter(Boolean)
      .join("\n");
    if (body && end > start) cues.push({ start, end, text: body });
  }
  return cues.sort((a, b) => a.start - b.start);
}

export function cueAt(cues: Cue[], time: number): string {
  for (let i = 0; i < cues.length; i++) {
    if (time >= cues[i].start && time <= cues[i].end) return cues[i].text;
    if (cues[i].start > time) break;
  }
  return "";
}

export function readStyle(): SubStyle {
  try {
    const raw = localStorage.getItem(SUB_STYLE_KEY);
    if (!raw) return DEFAULT_SUB_STYLE;
    const parsed = JSON.parse(raw) as Partial<SubStyle>;
    return {
      bg: Math.min(100, Math.max(0, Number(parsed.bg ?? DEFAULT_SUB_STYLE.bg))),
      size: Math.min(40, Math.max(12, Number(parsed.size ?? DEFAULT_SUB_STYLE.size))),
      pos: Math.min(35, Math.max(2, Number(parsed.pos ?? DEFAULT_SUB_STYLE.pos))),
    };
  } catch {
    return DEFAULT_SUB_STYLE;
  }
}

export function saveStyle(style: SubStyle): void {
  try {
    localStorage.setItem(SUB_STYLE_KEY, JSON.stringify(style));
  } catch {
    /* تجاهل */
  }
}

/** رابط ترجمة يمرّ عبر محوّل SRT→VTT الداخلي. */
export function proxySubtitle(url: string): string {
  if (!url) return "";
  if (url.startsWith("/api/")) return url;
  return `/api/subtitle?url=${encodeURIComponent(url)}`;
}
