import type { Metadata } from "next";
import { RoomsLobby } from "@/components/rooms/RoomsLobby";

export const metadata: Metadata = { title: "غرف المشاهدة", description: "شاهد الأفلام والمسلسلات مع أصدقائك في غرفة واحدة متزامنة — رابط وباركود ودردشة." };

export default function Page() {
  return <RoomsLobby />;
}
