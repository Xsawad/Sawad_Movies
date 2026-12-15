import { Inbox, SearchX } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description: string;
  icon?: "empty" | "search";
  action?: React.ReactNode;
}

export function EmptyState({ title, description, icon = "empty", action }: EmptyStateProps) {
  const Icon = icon === "search" ? SearchX : Inbox;
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center rounded-2xl border border-line bg-surface/60 px-6 py-14 text-center" role="status">
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-line bg-ink text-fg-muted">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <h3 className="text-lg font-bold text-white">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-fg-muted">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
