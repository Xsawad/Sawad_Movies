"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyButton({ value, label = "Copy", className }: { value: string; label?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("error");
    }
    setTimeout(() => setState("idle"), 2000);
  }

  return (
    <>
      <button type="button" onClick={copy} className={`btn btn-ghost btn-sm ${className ?? ""}`} aria-label={label}>
        {state === "copied" ? <Check className="h-4 w-4 text-time-green" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
        <span>{state === "copied" ? "Copied" : state === "error" ? "Copy failed" : label}</span>
      </button>
      <span className="sr-only" aria-live="polite">{state === "copied" ? "Copied to clipboard" : state === "error" ? "Could not copy" : ""}</span>
    </>
  );
}
