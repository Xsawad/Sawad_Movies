"use client";

import { useSyncExternalStore } from "react";

function subscribeToNothing(): () => void { return () => {}; }
function getCurrentYear(): number { return new Date().getFullYear(); }

export function Copyright() {
  const year = useSyncExternalStore(subscribeToNothing, getCurrentYear, getCurrentYear);
  return (
    <p className="text-xs text-fg-muted" suppressHydrationWarning>
      © {year} Sawad Movies. جميع الحقوق محفوظة.
    </p>
  );
}
