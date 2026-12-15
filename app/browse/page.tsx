import type { Metadata } from "next";
import { Suspense } from "react";
import { Browse, BrowseFallback } from "@/components/Browse";

export const metadata: Metadata = { title: "المكتبة", description: "كل الأفلام والمسلسلات في Sawad Movies — صفِّ حسب النوع والسنة والتصنيف." };

export default function Page() {
  return (
    <Suspense fallback={<BrowseFallback />}>
      <Browse mode="search" title="المكتبة" description="كل المحتوى في مكان واحد — ابحث أو صفِّ حسب النوع والسنة والتصنيف." />
    </Suspense>
  );
}
