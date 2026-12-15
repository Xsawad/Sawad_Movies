import type { Metadata } from "next";
import { Suspense } from "react";
import { CineDetail } from "@/components/cine/CineDetail";
import { Spinner } from "@/components/Spinner";

export const metadata: Metadata = { title: "مشاهدة" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense
      fallback={
        <div className="rail flex min-h-[60vh] items-center justify-center pb-20 pt-28">
          <Spinner size={38} />
        </div>
      }
    >
      <CineDetail id={id} />
    </Suspense>
  );
}
