import type { Metadata } from "next";
import { ProfileView } from "@/components/profile/ProfileView";

export const metadata: Metadata = { title: "الملف الشخصي", description: "حسابك في Sawad Movies: صورتك واسمك وقائمتك وغرفك." };

export default function Page() {
  return <ProfileView />;
}
