"use client";

import { cn } from "@/lib/utils";

export interface AvatarSource {
  displayName?: string;
  username?: string;
  avatar?: string;
  accent?: string;
  frame?: string;
  nameColor?: string;
}

const sizes: Record<string, string> = {
  xs: "h-6 w-6 text-[0.6rem]",
  sm: "h-8 w-8 text-[0.72rem]",
  md: "h-10 w-10 text-sm",
  lg: "h-14 w-14 text-lg",
  xl: "h-24 w-24 text-3xl",
};

/** أفاتار: صورة مرفوعة أو حرف الاسم بتدرّج، مع إطار متحرك اختياري. */
export function Avatar({ user, size = "md", className }: { user: AvatarSource; size?: keyof typeof sizes; className?: string }) {
  const name = (user.displayName || user.username || "").trim();
  const initial = name ? name.charAt(0).toUpperCase() : "?";
  const avatar = (user.avatar ?? "").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "").trim();
  const isImage = avatar.startsWith("http") || avatar.startsWith("data:image");
  const accent = user.accent || "#e11d2e";
  const frame = user.frame && user.frame !== "none" ? `av-frame-${user.frame}` : "";

  return (
    <span className={cn("av-wrap", frame, className)} data-size={size}>
      <span className={cn("av-core flex items-center justify-center overflow-hidden rounded-full font-black text-white", sizes[size])} style={{ background: `linear-gradient(145deg, ${accent}, rgba(0,0,0,0.72))` }}>
        {isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatar} alt={name} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
        ) : avatar && avatar.length <= 3 ? (
          <span>{avatar}</span>
        ) : (
          <span>{initial}</span>
        )}
      </span>
    </span>
  );
}

export function nameStyle(user: AvatarSource): React.CSSProperties | undefined {
  if (!user.nameColor) return undefined;
  return { color: user.nameColor, textShadow: `0 0 12px ${user.nameColor}66` };
}
