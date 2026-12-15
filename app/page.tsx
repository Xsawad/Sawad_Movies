import { Home } from "@/components/Home";
import { MegaRows } from "@/components/mega/MegaRows";

export default function Page() {
  return (
    <>
      <Home />
      <div className="rail space-y-2 pb-16">
        <MegaRows />
      </div>
    </>
  );
}
