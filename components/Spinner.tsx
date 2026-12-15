export function Spinner({
  size = 24,
  className = "",
  light = false,
}: {
  size?: number;
  className?: string;
  light?: boolean;
}) {
  return (
    <span
      role="status"
      aria-label="تحميل"
      className={`inline-block shrink-0 animate-spin rounded-full border-2 ${className}`}
      style={{
        width: size,
        height: size,
        borderColor: light ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.18)",
        borderTopColor: "var(--color-brand)",
      }}
    />
  );
}
