"use client";

import { useEffect, useState } from "react";
import { CineRow } from "./CineRow";
import { CineError, cineHome, type CineGroup } from "@/lib/cinemana";

/** صفوف سينمانا داخل الصفحة الرئيسية. */
export function CineHomeRows() {
  const [groups, setGroups] = useState<CineGroup[]>([]);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    cineHome(controller.signal)
      .then((g) => setGroups(g.slice(0, 6)))
      .catch((err: unknown) => {
        if (err instanceof CineError && err.kind === "offline") setOffline(true);
      });
    return () => controller.abort();
  }, []);

  if (offline) {
    return (
      <section className="rail pt-8">
        <div className="rounded-2xl border border-line bg-surface/60 p-5 text-sm text-fg-muted">
          المكتبة غير متصلة الآن — شغّلها بالأمر <span className="font-mono text-fg-dim" dir="ltr">npm run cine</span> ثم أعد تحميل الصفحة.
        </div>
      </section>
    );
  }

  if (!groups.length) return null;

  return (
    <>
      {groups.map((group) => (
        <CineRow
          key={group.title}
          title={group.title}
          items={group.content}
          href="/catalog"
          subtitle="بجودات حتى 4K وترجمة عربية"
        />
      ))}
    </>
  );
}
