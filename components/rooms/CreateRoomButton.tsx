"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PartyPopper } from "lucide-react";
import { api } from "@/lib/social";
import { useSession } from "@/components/auth/SessionProvider";
import { Spinner } from "@/components/Spinner";

interface Props {
  mediaUid: string;
  title: string;
  poster: string;
  sources: unknown[];
  subAr?: string;
  subEn?: string;
}

/** زر إنشاء غرفة مشاهدة فوراً من صفحة العمل. */
export function CreateRoomButton({ mediaUid, title, poster, sources, subAr, subEn }: Props) {
  const { user, openAuth } = useSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!user) {
      openAuth("login", "سجّل الدخول لإنشاء غرفة مشاهدة مع أصدقائك");
      return;
    }
    setBusy(true);
    try {
      const res = await api.createRoom({
        name: `مشاهدة ${title}`,
        mediaUid,
        title,
        poster,
        sources,
        subAr: subAr ?? "",
        subEn: subEn ?? "",
      });
      router.push(`/rooms/${res.code}`);
    } catch {
      router.push("/rooms");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" onClick={create} disabled={busy} className="btn btn-outline">
      {busy ? <Spinner size={18} /> : <PartyPopper className="h-4.5 w-4.5 text-brand" aria-hidden="true" />}
      شاهد مع أصدقائك
    </button>
  );
}
