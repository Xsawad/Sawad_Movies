"use client";

import { useEffect } from "react";
import { RotateCcw } from "lucide-react";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);

  return (
    <div className="rail flex min-h-[70vh] flex-col items-center justify-center pb-16 pt-24 text-center">
      <p className="eyebrow text-brand">خطأ غير متوقع</p>
      <h1 className="mt-3 text-2xl font-extrabold text-white">حدث خلل أثناء عرض الصفحة</h1>
      <p className="mt-2 max-w-md text-sm text-fg-muted">جرّب إعادة المحاولة، وإن استمرت المشكلة راسل الدعم.</p>
      <button type="button" onClick={reset} className="btn btn-white mt-6">
        <RotateCcw className="h-4.5 w-4.5" aria-hidden="true" /> إعادة المحاولة
      </button>
    </div>
  );
}
