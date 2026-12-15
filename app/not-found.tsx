import Link from "next/link";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="rail flex min-h-[70vh] flex-col items-center justify-center pb-16 pt-24 text-center">
      <p className="display text-7xl font-black text-brand">404</p>
      <h1 className="mt-4 text-2xl font-extrabold text-white">لم نجد هذه الصفحة</h1>
      <p className="mt-2 max-w-md text-sm text-fg-muted">قد يكون الرابط قديماً أو أن المحتوى أُزيل من المكتبة.</p>
      <Link href="/" className="btn btn-white mt-6">
        <Compass className="h-4.5 w-4.5" aria-hidden="true" /> العودة للرئيسية
      </Link>
    </div>
  );
}
