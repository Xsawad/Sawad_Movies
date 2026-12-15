import type { Metadata } from "next";
import { Suspense } from "react";
import { Browse, BrowseFallback } from "@/components/Browse";

export const metadata: Metadata = { title: "مسلسلات", description: "كل المسلسلات — صفِّ حسب الأحدث أو الأقدم أو السنة أو التصنيف، بجودات حتى 4K وترجمة عربية." };

export default function Page() {
  return (
    <Suspense fallback={<BrowseFallback />}>
      <Browse forcedType="series" mode="type" title="مسلسلات" description="كل المسلسلات — صفِّ حسب الأحدث أو الأقدم أو السنة أو التصنيف، بجودات حتى 4K وترجمة عربية." />
    </Suspense>
  );
}
