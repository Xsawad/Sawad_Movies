import type { Metadata } from "next";
import { MyList } from "@/components/MyList";

export const metadata: Metadata = { title: "قائمتي", description: "الأفلام والمسلسلات التي حفظتها للمشاهدة لاحقاً." };

export default function Page() {
  return <MyList />;
}
