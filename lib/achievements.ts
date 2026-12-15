/* الإنجازات والمهمات والمستويات — مشتركة بين السيرفر والواجهة. */

export interface Metrics {
  watches: number;
  ratings: number;
  likes: number;
  rooms: number;
  lists: number;
  messages: number;
  days: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  metric: keyof Metrics;
  tiers: number[];
  unit: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "watcher", title: "مشاهد", desc: "عدد الأعمال التي شاهدتها", metric: "watches", tiers: [1, 10, 50, 150, 500], unit: "عمل" },
  { id: "critic", title: "ناقد", desc: "عدد تقييماتك النجومية", metric: "ratings", tiers: [1, 10, 40, 120, 300], unit: "تقييم" },
  { id: "supporter", title: "مُشجّع", desc: "إعجابات وزّعتها", metric: "likes", tiers: [1, 15, 60, 200, 500], unit: "إعجاب" },
  { id: "host", title: "مضيف سينما", desc: "غرف مشاهدة أنشأتها", metric: "rooms", tiers: [1, 5, 20, 50, 100], unit: "غرفة" },
  { id: "collector", title: "جامع", desc: "أعمال في قائمتك", metric: "lists", tiers: [1, 15, 60, 150, 400], unit: "عنوان" },
  { id: "talker", title: "ثرثار الغرفة", desc: "رسائل في الغرف", metric: "messages", tiers: [1, 30, 150, 500, 1500], unit: "رسالة" },
  { id: "loyal", title: "وفي", desc: "أيام منذ إنشاء حسابك", metric: "days", tiers: [1, 7, 30, 100, 365], unit: "يوم" },
];

export const TIER_NAMES = ["برونزي", "فضي", "ذهبي", "بلاتيني", "أسطوري"];
export const TIER_COLORS = ["#c07a3a", "#94a3b8", "#eab308", "#38bdf8", "#a855f7"];

const XP_WEIGHTS: Record<keyof Metrics, number> = {
  watches: 10,
  ratings: 15,
  likes: 4,
  rooms: 25,
  lists: 6,
  messages: 2,
  days: 3,
};

export function xpOf(metrics: Metrics): number {
  return (Object.keys(XP_WEIGHTS) as Array<keyof Metrics>).reduce(
    (sum, key) => sum + Math.min(metrics[key] || 0, 5000) * XP_WEIGHTS[key],
    0,
  );
}

/** عتبات المستويات — كل مستوى يحتاج زيادة تدريجية */
export function levelOf(xp: number): { level: number; current: number; next: number; percent: number } {
  let level = 1;
  let need = 100;
  let remaining = xp;
  while (remaining >= need && level < 60) {
    remaining -= need;
    level += 1;
    need = Math.round(need * 1.22);
  }
  return { level, current: remaining, next: need, percent: Math.round((remaining / need) * 100) };
}

export interface FrameDef {
  id: string;
  label: string;
  level: number;
}

export const FRAMES: FrameDef[] = [
  { id: "none", label: "بلا إطار", level: 0 },
  { id: "gold", label: "ذهبي", level: 1 },
  { id: "neon", label: "نيون", level: 2 },
  { id: "sunset", label: "غروب", level: 4 },
  { id: "ice", label: "جليدي", level: 6 },
  { id: "pulse", label: "نبض", level: 9 },
  { id: "orbit", label: "مدار", level: 12 },
  { id: "rainbow", label: "قوس قزح", level: 16 },
  { id: "fire", label: "لهب", level: 20 },
  { id: "prism", label: "منشور", level: 25 },
  { id: "legend", label: "أسطوري", level: 30 },
];

export const NAME_COLORS = ["", "#ffffff", "#ef4444", "#f59e0b", "#22c55e", "#38bdf8", "#a855f7", "#ec4899"];

export interface AchievementState {
  id: string;
  title: string;
  desc: string;
  unit: string;
  metric: number;
  tier: number;
  index: number;
  target: number;
  percent: number;
  color: string;
  tierName: string;
}

export function achievementStates(metrics: Metrics): AchievementState[] {
  return ACHIEVEMENTS.map((def) => {
    const value = metrics[def.metric] || 0;
    let index = 0;
    for (let i = 0; i < def.tiers.length; i++) if (value >= def.tiers[i]) index = i + 1;
    const target = def.tiers[Math.min(index, def.tiers.length - 1)];
    const prev = index > 0 ? def.tiers[index - 1] : 0;
    const percent = index >= def.tiers.length ? 100 : Math.round(((value - prev) / Math.max(1, target - prev)) * 100);
    return {
      id: def.id,
      title: def.title,
      desc: def.desc,
      unit: def.unit,
      metric: value,
      tier: index,
      index: Math.min(index, def.tiers.length),
      target,
      percent: Math.max(0, Math.min(100, percent)),
      color: TIER_COLORS[Math.max(0, index - 1)] ?? "#525252",
      tierName: index === 0 ? "لم يبدأ" : TIER_NAMES[Math.min(index - 1, TIER_NAMES.length - 1)],
    };
  });
}
