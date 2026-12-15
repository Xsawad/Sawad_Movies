import type { Metadata } from "next";
import { Suspense } from "react";
import { Browse, BrowseFallback } from "@/components/Browse";

export const metadata: Metadata = { title: "البحث", description: "ابحث عن أي فيلم أو مسلسل في Sawad Movies — ثم صفِّ حسب النوع أو السنة أو التقييم." };

export default function Page() {
  return (
    <Suspense fallback={<BrowseFallback />}>
      <Browse mode="search" title="البحث" description="ابحث بالاسم عن أي فيلم أو مسلسل، وصفِّ النتائج حسب النوع أو السنة أو التصنيف." />
    </Suspense>
  );
}
