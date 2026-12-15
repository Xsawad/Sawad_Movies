import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TitleDetail } from "@/components/TitleDetail";
import { LoadingState } from "@/components/LoadingState";
import { serverGetDetail } from "@/lib/server-api";
import { truncate } from "@/lib/utils";
import { cleanTitle } from "@/lib/title";

interface PageProps { params: Promise<{ id: string }>; }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return { title: "العنوان غير موجود" };
  try {
    const detail = await serverGetDetail(id);
    const post = detail?.post;
    if (!post) return { title: "العنوان غير موجود" };
    const title = cleanTitle(post.title, "عنوان");
    const description = truncate(post.story || `شاهد ${title} على Sawad Movies.`, 160);
    return {
      title,
      description,
      openGraph: { title, description, type: post.is_series ? "video.tv_show" : "video.movie", images: post.thumbnail ? [post.thumbnail] : undefined },
      twitter: { card: "summary_large_image", title, description, images: post.thumbnail ? [post.thumbnail] : undefined },
    };
  } catch { return {}; }
}

export default async function Page({ params }: PageProps) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  return (
    <Suspense fallback={<div className="rail pb-20 pt-28"><LoadingState /></div>}>
      <TitleDetail id={id} />
    </Suspense>
  );
}
