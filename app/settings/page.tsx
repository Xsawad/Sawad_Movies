import type { Metadata } from "next";
import { SettingsView } from "@/components/settings/SettingsView";

export const metadata: Metadata = {
  title: "الإعدادات",
  description: "تحكم كامل في المشغّل والترجمة والدردشة والخصوصية والمظهر.",
};

export default function Page() {
  return <SettingsView />;
}
