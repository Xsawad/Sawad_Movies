import { cn } from "@/lib/utils";

export interface CinemaLogoProps {
  compact?: boolean;
  className?: string;
  mark?: boolean;
  animated?: boolean;
}

export function CinemaLogo({ compact = false, className, mark = true }: CinemaLogoProps) {
  return (
    <span className={cn("sawad-logo", compact && "sawad-logo-compact", className)} role="img" aria-label="Sawad Movies">
      {mark ? (
        <span className="sawad-mark" aria-hidden="true">
          <svg viewBox="0 0 48 48" className="sawad-mark-svg">
            <defs>
              <linearGradient id="sawadGradient" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
                <stop stopColor="#ff5268" />
                <stop offset="1" stopColor="#a90019" />
              </linearGradient>
            </defs>
            <path d="M8 13.5 24 4l16 9.5v21L24 44 8 34.5z" fill="#101116" stroke="url(#sawadGradient)" strokeWidth="1.8"/>
            <path d="M31.5 16.5c-2-2-4.5-3-8-3-5 0-8 2.4-8 6 0 8 16 3.5 16 10 0 3.7-3.5 5.8-8.5 5.8-3.6 0-6.8-1.1-9-3.2" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round"/>
            <path d="M24 8v5" stroke="#ff5268" strokeWidth="2" strokeLinecap="round"/>
          </svg>
        </span>
      ) : null}
      <span className="sawad-word" aria-hidden="true"><span>Sawad</span><span className="sawad-word-accent">Movies</span></span>
    </span>
  );
}
