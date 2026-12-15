import type { Metadata } from "next";
import { Suspense } from "react";
import { CineCatalog } from "@/components/cine/CineCatalog";
import { CineGridSkeleton } from "@/components/cine/CineCard";

export const metadata: Metadata = {
  title: "المكتبة الكبرى",
  description: "آلاف الأفلام والمسلسلات بجودات حتى 4K مع تقييمات وترجمة عربية — بحث وتصفية.",
};

export default function Page() {
  return (
    <Suspense fallback={<div className="rail pb-16 pt-28"><CineGridSkeleton /></div>}>
      <CineCatalog />
    </Suspense>
  );
}
