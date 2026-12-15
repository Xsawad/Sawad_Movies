import type { Metadata } from "next";
import { ConnectView } from "@/components/connect/ConnectView";

export const metadata: Metadata = {
  title: "الاتصال الذكي بالشبكة",
  description:
    "اكتشف جهاز Sawad Movies على شبكتك المحلية واتصل به بضغطة واحدة، مع إدخال عنوان يدوي وحفظ الجهاز كافتراضي.",
};

export default function ConnectPage() {
  return (
    <main className="min-h-screen bg-[#07070a]">
      <ConnectView />
    </main>
  );
}
