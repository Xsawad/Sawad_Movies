import type { Metadata } from "next";
import { RoomView } from "@/components/rooms/RoomView";

export const metadata: Metadata = { title: "غرفة مشاهدة", description: "شاهدوا معاً في وقت واحد — دردشة وتحكم كامل من المضيف." };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <RoomView code={code.toUpperCase()} />;
}
