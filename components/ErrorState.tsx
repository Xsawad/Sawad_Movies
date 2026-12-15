"use client";

import { AlertCircle, RotateCcw } from "lucide-react";

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  compact?: boolean;
  offline?: boolean;
}

export function ErrorState({ title = "حدث خطأ", message, onRetry, retryLabel = "إعادة المحاولة", compact = false }: ErrorStateProps) {
  return (
    <div className={compact ? "rounded-2xl border border-line bg-surface px-5 py-8 text-center" : "mx-auto max-w-lg rounded-2xl border border-line bg-surface/70 px-6 py-12 text-center"} role="alert">
      <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-brand/30 bg-brand/10 text-brand" aria-hidden="true">
        <AlertCircle className="h-5 w-5" />
      </span>
      <h3 className="text-lg font-bold text-white">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-fg-muted">{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="btn btn-outline btn-sm mt-5">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}
